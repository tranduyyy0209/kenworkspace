import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  enableVirtualMicRouteOnly,
  isVirtualLessonAudioEnabled,
  killAllVirtualVoicePumpProcesses,
  pumpMp3ToVirtualMic,
} from "@/lib/virtual-lesson-audio";
import {
  getBlackholePumpStatus,
  getSpeakerMirrorDevice,
} from "@/lib/blackhole-feed-server";
import {
  MACOS_SAY_BASE_RATE,
  isMacosSystemTtsAvailable,
  synthesizeMacosSystemSpeechMp3,
} from "@/lib/macos-system-tts";
import {
  parseTutorVoiceGender,
  pickRandomStudentVoice,
  resolveTutorVoice,
  PREPLY_LESSON_TTS_SPEED,
  PREPLY_LESSON_VOICE_GAP_SEC,
  type TutorVoiceGender,
} from "@/lib/preply-lesson-voice-config";
import { buildFullLessonVoiceScript, padLectureToWallClockFill } from "@/lib/preply-lesson-lecture-generator";
import {
  buildLessonVoiceScript,
  capVoiceSegmentsForTrial,
  estimateVoiceDurationSec,
  resolveNonOverlappingVoiceTimeline,
  type LessonVoiceMessage,
  type LessonVoiceSegment,
} from "@/lib/preply-lesson-voice-script";

const SESSION_ROOT = "/tmp/preply-lesson-voice";
const ACTIVE_SESSION_FILE = "/tmp/preply-lesson-voice-active.json";
const VOICE_STATUS_FILE = "/tmp/preply-lesson-voice-status.json";

type PreparedSegment = LessonVoiceSegment & { file: string };

type LessonVoiceProfiles = {
  tutorVoice: string;
  studentVoice: string;
  tutorGender: TutorVoiceGender;
};

type ActiveVoiceSession = {
  sessionId: string;
  lessonStartMs: number;
  lessonEndMs: number;
  cancel: () => void;
};

let activeVoiceSession: ActiveVoiceSession | null = null;
/** Bumped on cancel — in-flight pump steps must no-op. */
let playGeneration = 0;
let voicePreparingCount = 0;
/** Bumped on stop / new arm — in-flight TTS prep must not start if epoch changed. */
let voiceArmEpoch = 0;
let lessonWallClockStopTimer: ReturnType<typeof setTimeout> | null = null;
let voiceSegmentsPumped = 0;
let voiceLastPumpError: string | null = null;
let voicePumpFailStreak = 0;

export function getPreplyLessonVoiceRuntimeStatus(): {
  segmentsPumped: number;
  lastPumpError: string | null;
  pumpFailStreak: number;
  blackholePump: ReturnType<typeof getBlackholePumpStatus>;
} {
  const persisted = readPersistedVoiceStatus();
  return {
    segmentsPumped: Math.max(voiceSegmentsPumped, persisted.segmentsPumped),
    lastPumpError: voiceLastPumpError ?? persisted.lastPumpError,
    pumpFailStreak: Math.max(voicePumpFailStreak, persisted.pumpFailStreak),
    blackholePump: getBlackholePumpStatus(),
  };
}

function resetVoicePumpMetrics(): void {
  voiceSegmentsPumped = 0;
  voiceLastPumpError = null;
  voicePumpFailStreak = 0;
  persistVoiceStatusFile();
}

function persistVoiceStatusFile(extra?: Record<string, unknown>): void {
  try {
    writeFileSync(
      VOICE_STATUS_FILE,
      JSON.stringify({
        segmentsPumped: voiceSegmentsPumped,
        lastPumpError: voiceLastPumpError,
        pumpFailStreak: voicePumpFailStreak,
        sessionId: activeVoiceSession?.sessionId ?? null,
        lessonEndMs: activeVoiceSession?.lessonEndMs ?? null,
        voicePlaying: activeVoiceSession != null,
        updatedAt: Date.now(),
        ...extra,
      }),
    );
  } catch {
    /* */
  }
}

function readPersistedVoiceStatus(): {
  segmentsPumped: number;
  lastPumpError: string | null;
  pumpFailStreak: number;
} {
  try {
    if (!existsSync(VOICE_STATUS_FILE)) {
      return { segmentsPumped: 0, lastPumpError: null, pumpFailStreak: 0 };
    }
    const raw = JSON.parse(readFileSync(VOICE_STATUS_FILE, "utf8")) as {
      segmentsPumped?: number;
      lastPumpError?: string | null;
      pumpFailStreak?: number;
    };
    return {
      segmentsPumped: raw.segmentsPumped ?? 0,
      lastPumpError: raw.lastPumpError ?? null,
      pumpFailStreak: raw.pumpFailStreak ?? 0,
    };
  } catch {
    return { segmentsPumped: 0, lastPumpError: null, pumpFailStreak: 0 };
  }
}

function clearLessonWallClockStopTimer(): void {
  if (lessonWallClockStopTimer) {
    clearTimeout(lessonWallClockStopTimer);
    lessonWallClockStopTimer = null;
  }
}

function scheduleLessonWallClockStop(sessionId: string, durationSec: number): void {
  clearLessonWallClockStopTimer();
  const ms = Math.max(60, durationSec) * 1000;
  lessonWallClockStopTimer = setTimeout(() => {
    lessonWallClockStopTimer = null;
    if (activeVoiceSession?.sessionId !== sessionId) return;
    console.log(
      `[preply-voice] lesson wall clock ended (${Math.round(durationSec / 60)} min) — stop pump`,
    );
    void stopPreplyLessonVoicePlayback();
  }, ms);
}

/** Claim a new voice generation (cancels any active playback). */
export function claimVoiceArmEpoch(): number {
  voiceArmEpoch += 1;
  cancelActiveVoiceSession();
  return voiceArmEpoch;
}

function bumpVoiceArmEpoch(): void {
  voiceArmEpoch += 1;
  cancelActiveVoiceSession();
}

export function isPreplyLessonVoiceEnabled(): boolean {
  if (!isVirtualLessonAudioEnabled()) return false;
  const flag = process.env.PREPLY_LESSON_VOICE?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return isMacosSystemTtsAvailable();
}

async function routeVirtualMicForVoice(): Promise<
  | { ok: true; monitor: string | null; blackholeDevice: string }
  | { ok: false; error: string }
> {
  const route = await enableVirtualMicRouteOnly();
  if (!route.ok) return route;
  const mirror = await getSpeakerMirrorDevice();
  console.log(
    `[preply-voice] pump → ${route.monitorOutput}${mirror ? `, mirror → ${mirror}` : ""}`,
  );
  return {
    ok: true,
    monitor: mirror,
    blackholeDevice: route.monitorOutput ?? "BlackHole 2ch",
  };
}

/** Pump one segment; returns false on failure (loop continues). */
async function playLessonSegmentMp3(
  filePath: string,
  monitorDevice: string | null,
): Promise<boolean> {
  if (!activeVoiceSession) return false;
  try {
    await pumpMp3ToVirtualMic(filePath, { monitorDevice });
    voicePumpFailStreak = 0;
    voiceSegmentsPumped += 1;
    voiceLastPumpError = null;
    persistVoiceStatusFile();
    return true;
  } catch (e) {
    if (e instanceof Error) {
      if (e.message.includes("SIGTERM") || e.message.includes("exit null")) {
        return false;
      }
      voiceLastPumpError = e.message;
      voicePumpFailStreak += 1;
      persistVoiceStatusFile();
      console.error(`[preply-voice] pump failed (${voicePumpFailStreak}x):`, e.message);
      return false;
    }
    return false;
  }
}

async function synthesizeSegment(
  seg: LessonVoiceSegment,
  outPath: string,
  voices: LessonVoiceProfiles,
): Promise<LessonVoiceSegment> {
  const voice =
    seg.role === "teacher" ? voices.tutorVoice : voices.studentVoice;
  const sayRate = Math.round(MACOS_SAY_BASE_RATE * PREPLY_LESSON_TTS_SPEED);
  await synthesizeMacosSystemSpeechMp3(seg.text, {
    voice,
    rate: sayRate,
    outPath,
    maxInputChars: 1000,
  });
  return {
    ...seg,
    durationSec: seg.durationSec ?? estimateVoiceDurationSec(seg.text),
  };
}

export async function preparePreplyLessonVoiceSession(params: {
  messages: LessonVoiceMessage[];
  durationSec: number;
  tutorGender?: TutorVoiceGender;
}): Promise<
  | {
      ok: true;
      sessionId: string;
      segments: LessonVoiceSegment[];
      voices: LessonVoiceProfiles;
    }
  | { ok: false; error: string }
> {
  if (!isPreplyLessonVoiceEnabled()) {
    return { ok: false, error: "Lesson voice disabled or macOS system TTS unavailable" };
  }

  const durationSec = Math.max(60, params.durationSec);
  let segments = buildLessonVoiceScript(params.messages, durationSec);
  segments = resolveNonOverlappingVoiceTimeline(segments, durationSec);

  if (segments.length === 0) {
    return { ok: false, error: "No speakable voice segments" };
  }

  const tutorGender = parseTutorVoiceGender(params.tutorGender);
  const voices: LessonVoiceProfiles = {
    tutorGender,
    tutorVoice: resolveTutorVoice(tutorGender),
    studentVoice: pickRandomStudentVoice(tutorGender),
  };

  const sessionId = randomUUID();
  const dir = path.join(SESSION_ROOT, sessionId);
  mkdirSync(dir, { recursive: true });

  const prepared: PreparedSegment[] = [];
  const concurrency = 3;
  for (let i = 0; i < segments.length; i += concurrency) {
    const batch = segments.slice(i, i + concurrency);
    const done = await Promise.all(
      batch.map(async (seg, j) => {
        const idx = i + j;
        const file = path.join(dir, `seg-${String(idx).padStart(3, "0")}.mp3`);
        const withDur = await synthesizeSegment(seg, file, voices);
        return { ...withDur, file };
      }),
    );
    prepared.push(...done);
  }

  const manifest = {
    sessionId,
    durationSec,
    voices,
    segments: prepared.map(({ file, ...seg }) => ({ ...seg, file })),
  };
  await writeFile(
    path.join(dir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  );

  return {
    ok: true,
    sessionId,
    voices,
    segments: prepared.map(({ file, ...seg }) => {
      void file;
      return seg;
    }),
  };
}

function cancelActiveVoiceSession(): void {
  activeVoiceSession?.cancel();
  activeVoiceSession = null;
  clearLessonWallClockStopTimer();
  playGeneration += 1;
  void killAllVirtualVoicePumpProcesses();
  try {
    if (existsSync(ACTIVE_SESSION_FILE)) rmSync(ACTIVE_SESSION_FILE);
    if (existsSync(VOICE_STATUS_FILE)) rmSync(VOICE_STATUS_FILE);
  } catch {
    /* */
  }
}

function isAiLectureVoiceEnabled(): boolean {
  return process.env.PREPLY_LESSON_VOICE_AI_LECTURE?.trim() === "1";
}

function clampVoiceMaxSegments(raw: string | undefined, fallback: number): number {
  const n = Number(raw?.trim());
  if (!Number.isFinite(n) || n < 8) return fallback;
  return Math.min(900, Math.round(n));
}

/** Full lesson script up front — no thin quick loop then background expand. */
async function resolveSegmentsForLesson(
  messages: LessonVoiceMessage[],
  durationSec: number,
  maxSegments?: number,
): Promise<LessonVoiceSegment[]> {
  const d = Math.max(60, durationSec);
  let segments: LessonVoiceSegment[];
  if (isAiLectureVoiceEnabled()) {
    segments = await buildFullLessonVoiceScript(messages, d);
    if (d <= 26 * 60) {
      segments = capVoiceSegmentsForTrial(segments, 900);
    }
  } else {
    segments = buildLessonVoiceScript(messages, d);
    segments = padLectureToWallClockFill(segments, d);
    segments = resolveNonOverlappingVoiceTimeline(segments, d);
    const maxSeg =
      d <= 26 * 60
        ? 900
        : clampVoiceMaxSegments(process.env.PREPLY_LESSON_VOICE_MAX_SEGMENTS, 500);
    if (segments.length > maxSeg) {
      segments = capVoiceSegmentsForTrial(segments, maxSeg);
    }
  }
  if (maxSegments != null && maxSegments > 0) {
    segments = segments.slice(0, maxSegments);
  }
  const speechSec = segments.reduce(
    (n, s) => n + estimateVoiceDurationSec(s.text),
    0,
  );
  console.log(
    `[preply-voice] ${segments.length} segments, ~${Math.round(speechSec / 60)} min speech / ${Math.round(d / 60)} min lesson`,
  );
  return segments;
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Poll-based loop — start only after first MP3 exists. */
function createContinuousVoicePump(params: {
  sessionId: string;
  lessonEndMs: number;
  monitor: string | null;
  getPrepared: () => readonly PreparedSegment[];
  isSynthComplete: () => boolean;
  onFirstPump?: () => void;
}): { cancel: () => void; start: () => void } {
  let cancelled = false;
  let started = false;
  let cursor = 0;
  let firstPump = true;
  const minGapMs = Math.round(PREPLY_LESSON_VOICE_GAP_SEC * 1000);

  const cancel = () => {
    cancelled = true;
  };

  const start = () => {
    if (started || cancelled) return;
    started = true;
    void (async () => {
      try {
        while (!cancelled && Date.now() < params.lessonEndMs) {
          if (activeVoiceSession?.sessionId !== params.sessionId) {
            console.warn("[preply-voice] pump exit — session replaced or stopped");
            break;
          }

          const prepared = params.getPrepared();
          if (cursor >= prepared.length) {
            if (!params.isSynthComplete()) {
              await sleep(150);
              continue;
            }
            if (prepared.length === 0) {
              await sleep(300);
              continue;
            }
            cursor = 0;
          }

          const seg = prepared[cursor]!;
          cursor += 1;
          if (firstPump) {
            firstPump = false;
            params.onFirstPump?.();
            console.log(
              `[preply-voice] pump → BlackHole (${seg.role}, ${prepared.length} ready)`,
            );
          }

          await playLessonSegmentMp3(seg.file, params.monitor);
          if (voicePumpFailStreak >= 5) {
            console.error(
              "[preply-voice] 5+ pump failures — check BlackHole 2ch; npm run lesson-audio:setup",
            );
            await sleep(2_000);
          }
          await sleep(minGapMs);
        }
      } catch (e) {
        console.error(
          "[preply-voice] pump loop fatal:",
          e instanceof Error ? e.message : e,
        );
      }
    })();
  };

  return { cancel, start };
}

async function waitForVoicePump(
  minSegments: number,
  timeoutMs: number,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (voiceSegmentsPumped >= minSegments) return true;
    const persisted = readPersistedVoiceStatus();
    if (persisted.segmentsPumped >= minSegments) return true;
    await sleep(200);
  }
  return voiceSegmentsPumped >= minSegments;
}

export async function startPreplyLessonVoicePlayback(params: {
  messages: LessonVoiceMessage[];
  durationSec: number;
  lessonStartMs: number;
  tutorGender?: TutorVoiceGender;
  armEpoch: number;
  /** Room test: cap segment count. */
  maxSegments?: number;
  /** Room test: cap wall-clock playback (default: full lesson). */
  testMaxWallSec?: number;
}): Promise<
  | {
      ok: true;
      sessionId: string;
      segmentCount: number;
      segmentsPumped: number;
      blackholeDevice: string;
      speakerMirror: string | null;
      mode: "voice";
      tutorGender: TutorVoiceGender;
      studentVoice: string;
    }
  | { ok: false; error: string }
> {
  if (!isVirtualLessonAudioEnabled()) {
    return { ok: false, error: "Virtual lesson audio disabled or unsupported OS" };
  }

  const { armEpoch } = params;

  voicePreparingCount += 1;
  let endPreparing = false;
  const markPreparingDone = () => {
    if (endPreparing) return;
    endPreparing = true;
    voicePreparingCount = Math.max(0, voicePreparingCount - 1);
  };

  try {
    const durationSec = Math.max(60, params.durationSec);
    const wallSec = params.testMaxWallSec ?? durationSec;
    resetVoicePumpMetrics();

    const segments = await resolveSegmentsForLesson(
      params.messages,
      durationSec,
      params.maxSegments,
    );
    if (segments.length === 0) {
      return { ok: false, error: "No speakable voice segments" };
    }

    const tutorGender = parseTutorVoiceGender(params.tutorGender);
    const voices: LessonVoiceProfiles = {
      tutorGender,
      tutorVoice: resolveTutorVoice(tutorGender),
      studentVoice: pickRandomStudentVoice(tutorGender),
    };

    const sessionId = randomUUID();
    const dir = path.join(SESSION_ROOT, sessionId);
    mkdirSync(dir, { recursive: true });
    const lessonEndMs = Date.now() + wallSec * 1000;

    const armed = await routeVirtualMicForVoice();
    if (!armed.ok) return armed;

    const prepared: PreparedSegment[] = [];
    const synthDoneRef = { value: false };
    let nextSynthIndex = 1;
    let pumpCtl: { cancel: () => void; start: () => void } | null = null;

    const sessionCancel = () => {
      pumpCtl?.cancel();
    };

    activeVoiceSession = {
      sessionId,
      lessonStartMs: Date.now(),
      lessonEndMs,
      cancel: sessionCancel,
    };
    persistVoiceStatusFile({
      blackholeDevice: armed.blackholeDevice,
      speakerMirror: armed.monitor,
    });
    scheduleLessonWallClockStop(sessionId, wallSec);

    pumpCtl = createContinuousVoicePump({
      sessionId,
      lessonEndMs,
      monitor: armed.monitor,
      getPrepared: () => prepared,
      isSynthComplete: () => synthDoneRef.value,
      onFirstPump: markPreparingDone,
    });

    const synthesizeOne = async (i: number): Promise<boolean> => {
      if (armEpoch !== voiceArmEpoch) {
        pumpCtl?.cancel();
        return false;
      }
      const seg = segments[i];
      if (!seg) return false;
      const file = path.join(dir, `seg-${String(i).padStart(4, "0")}.mp3`);
      const withDur = await synthesizeSegment(seg, file, voices);
      prepared.push({ ...withDur, file });
      return true;
    };

    if (!(await synthesizeOne(0))) {
      cancelActiveVoiceSession();
      return { ok: false, error: "Voice cancelled" };
    }
    pumpCtl.start();

    const pumped = await waitForVoicePump(1, 30_000);
    if (!pumped) {
      cancelActiveVoiceSession();
      const err =
        voiceLastPumpError ?? readPersistedVoiceStatus().lastPumpError;
      return {
        ok: false,
        error:
          err ??
          "Không pump được âm thanh — kiểm tra BlackHole 2ch + ffmpeg (npm run lesson-audio:setup)",
      };
    }

    writeFileSync(
      ACTIVE_SESSION_FILE,
      JSON.stringify({ sessionId, lessonEndMs, mode: "voice" }),
    );

    const synthConcurrency = 4;
    void (async () => {
      try {
        const workers = Array.from(
          {
            length: Math.min(
              synthConcurrency,
              Math.max(1, segments.length - 1),
            ),
          },
          async () => {
            while (nextSynthIndex < segments.length) {
              const i = nextSynthIndex++;
              if (!(await synthesizeOne(i))) return;
            }
          },
        );
        await Promise.all(workers);
        if (armEpoch === voiceArmEpoch) {
          await writeFile(
            path.join(dir, "manifest.json"),
            JSON.stringify(
              {
                sessionId,
                durationSec,
                lessonEndMs,
                voices,
                segments: prepared.map(({ file, ...seg }) => ({ ...seg, file })),
              },
              null,
              2,
            ),
          );
        }
      } catch (e) {
        console.warn(
          "[preply-voice] background synth:",
          e instanceof Error ? e.message : e,
        );
      } finally {
        synthDoneRef.value = true;
        markPreparingDone();
      }
    })();

    return {
      ok: true,
      sessionId,
      segmentCount: segments.length,
      segmentsPumped: voiceSegmentsPumped,
      blackholeDevice: armed.blackholeDevice,
      speakerMirror: armed.monitor,
      mode: "voice",
      tutorGender: voices.tutorGender,
      studentVoice: voices.studentVoice,
    };
  } catch (e) {
    cancelActiveVoiceSession();
    return {
      ok: false,
      error: e instanceof Error ? e.message : "Voice start failed",
    };
  } finally {
    markPreparingDone();
  }
}

export async function stopPreplyLessonVoicePlayback(): Promise<void> {
  bumpVoiceArmEpoch();
  await killAllVirtualVoicePumpProcesses();
}

export function isPreplyLessonVoicePlaying(): boolean {
  if (activeVoiceSession != null) return true;
  try {
    if (!existsSync(VOICE_STATUS_FILE)) return false;
    const raw = JSON.parse(readFileSync(VOICE_STATUS_FILE, "utf8")) as {
      voicePlaying?: boolean;
      lessonEndMs?: number;
      updatedAt?: number;
    };
    if (!raw.voicePlaying) return false;
    if (raw.lessonEndMs && Date.now() > raw.lessonEndMs + 60_000) return false;
    if (raw.updatedAt && Date.now() - raw.updatedAt > 2 * 60 * 60 * 1000) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isPreplyLessonVoicePreparing(): boolean {
  return voicePreparingCount > 0;
}

/**
 * Room test — plays to BlackHole (Preply mic) + Mac speakers (mirror on by default).
 */
export async function startPreplyLessonVoiceRoomTest(params?: {
  messages?: LessonVoiceMessage[];
  durationSec?: number;
  maxSegments?: number;
  tutorGender?: TutorVoiceGender;
  /** Skip AI lecture — fast rule-based script only. */
  quick?: boolean;
}): Promise<
  | {
      ok: true;
      sessionId: string;
      segmentCount: number;
      segmentsPumped: number;
      monitorOutput: string;
      speakerMirror: string | null;
      mode: "voice_test";
    }
  | { ok: false; error: string }
> {
  if (!isPreplyLessonVoiceEnabled()) {
    return { ok: false, error: "Lesson voice disabled or macOS system TTS unavailable" };
  }

  const durationSec = params?.durationSec ?? 120;
  const messages =
    params?.messages ??
    ([
      {
        role: "teacher" as const,
        text: "Hello, this is a voice test. You should hear me on your speakers and on BlackHole.",
        atSec: 0,
      },
      {
        role: "student" as const,
        text: "I can hear the test on my side as well.",
        atSec: 8,
      },
    ] satisfies LessonVoiceMessage[]);

  const armEpoch = claimVoiceArmEpoch();
  const result = await startPreplyLessonVoicePlayback({
    messages,
    durationSec,
    lessonStartMs: Date.now(),
    tutorGender: params?.tutorGender,
    armEpoch,
    maxSegments: params?.maxSegments ?? (params?.quick ? 6 : undefined),
    testMaxWallSec: Math.min(durationSec, 600),
  });

  if (!result.ok) return result;

  return {
    ok: true,
    sessionId: result.sessionId,
    segmentCount: result.segmentCount,
    segmentsPumped: result.segmentsPumped,
    monitorOutput: result.blackholeDevice,
    speakerMirror: result.speakerMirror,
    mode: "voice_test",
  };
}
