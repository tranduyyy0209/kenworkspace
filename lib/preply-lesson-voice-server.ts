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
  enableBlackholeMicRouteOnly,
  getMonitorOutputDevice,
  isBlackholeLessonAudioEnabled,
  killAllVoicePumpProcesses,
  pumpMp3ToBlackhole,
} from "@/lib/blackhole-feed-server";
import {
  parseTutorVoiceGender,
  pickRandomStudentVoice,
  resolveTutorVoice,
  PREPLY_LESSON_TTS_MODEL,
  PREPLY_LESSON_TTS_SPEED,
  type TutorVoiceGender,
} from "@/lib/preply-lesson-voice-config";
import { buildFullLessonVoiceScript } from "@/lib/preply-lesson-lecture-generator";
import {
  buildLessonVoiceScript,
  capVoiceSegmentsForTrial,
  estimateVoiceDurationSec,
  resolveNonOverlappingVoiceTimeline,
  type LessonVoiceMessage,
  type LessonVoiceSegment,
} from "@/lib/preply-lesson-voice-script";
import { synthesizeOpenAiSpeechMp3 } from "@/lib/openai-tts-server";

const SESSION_ROOT = "/tmp/preply-lesson-voice";
const ACTIVE_SESSION_FILE = "/tmp/preply-lesson-voice-active.json";

type PreparedSegment = LessonVoiceSegment & { file: string };

type LessonVoiceProfiles = {
  tutorVoice: string;
  studentVoice: string;
  tutorGender: TutorVoiceGender;
};

type ActiveVoiceSession = {
  sessionId: string;
  lessonStartMs: number;
  cancel: () => void;
};

let activeVoiceSession: ActiveVoiceSession | null = null;
let playChain: Promise<void> = Promise.resolve();
/** Bumped on cancel — in-flight playChain steps must no-op. */
let playGeneration = 0;
let voicePreparingCount = 0;
/** Bumped on stop / new arm — in-flight TTS prep must not start if epoch changed. */
let voiceArmEpoch = 0;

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
  if (process.platform !== "darwin") return false;
  const flag = process.env.PREPLY_LESSON_VOICE?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

async function routeBlackholeForVoice(): Promise<
  { ok: true; monitor: string | null } | { ok: false; error: string }
> {
  const route = await enableBlackholeMicRouteOnly();
  if (!route.ok) return route;
  const monitor =
    route.monitorOutput ?? (await getMonitorOutputDevice());
  console.log("[preply-voice] mic route → BlackHole (TTS dialogue pump ready)");
  return { ok: true, monitor };
}

/** Mac ffmpeg: pump one dialogue mp3 into BlackHole input (+ optional speaker mirror). */
async function playLessonSegmentMp3(
  filePath: string,
  monitorDevice: string | null,
): Promise<void> {
  if (!activeVoiceSession) return;
  try {
    await pumpMp3ToBlackhole(filePath, { monitorDevice });
  } catch (e) {
    if (
      e instanceof Error &&
      (e.message.includes("SIGTERM") || e.message.includes("exit null"))
    ) {
      return;
    }
    console.warn(
      "[preply-voice] ffmpeg pump BlackHole:",
      e instanceof Error ? e.message : e,
    );
    throw e;
  }
}

async function synthesizeSegment(
  seg: LessonVoiceSegment,
  outPath: string,
  voices: LessonVoiceProfiles,
): Promise<LessonVoiceSegment> {
  const voice =
    seg.role === "teacher" ? voices.tutorVoice : voices.studentVoice;
  const buf = await synthesizeOpenAiSpeechMp3(seg.text, {
    model: PREPLY_LESSON_TTS_MODEL,
    voice,
    speed: PREPLY_LESSON_TTS_SPEED,
    maxInputChars: 500,
  });
  await writeFile(outPath, buf);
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
    return { ok: false, error: "Lesson voice disabled or missing OPENAI_API_KEY" };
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
  playGeneration += 1;
  playChain = Promise.resolve();
  void killAllVoicePumpProcesses();
  try {
    if (existsSync(ACTIVE_SESSION_FILE)) rmSync(ACTIVE_SESSION_FILE);
  } catch {
    /* */
  }
}

function resolvePlaybackAnchorMs(lessonStartMs: number): number {
  const now = Date.now();
  // Lesson already running (or within 30s) — anchor voice to now, not stale client clock.
  if (lessonStartMs <= now + 30_000) return now + 2_000;
  return lessonStartMs;
}

function createProgressiveVoiceScheduler(params: {
  playbackAnchorMs: number;
  monitor: string | null;
  onFirstSegmentScheduled?: () => void;
}): {
  schedule: (seg: PreparedSegment) => void;
  cancel: () => void;
} {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let cancelled = false;
  let firstScheduled = false;

  const cancel = () => {
    cancelled = true;
    for (const t of timers) clearTimeout(t);
  };

  const schedule = (seg: PreparedSegment) => {
    if (cancelled) return;
    const targetMs = params.playbackAnchorMs + seg.atSec * 1000;
    let delay = Math.max(0, targetMs - Date.now());
    if (!firstScheduled) {
      firstScheduled = true;
      delay = Math.min(delay, 2_000);
      params.onFirstSegmentScheduled?.();
      console.log(
        `[preply-voice] ffmpeg TTS → BlackHole in ${Math.round(delay / 1000)}s (${seg.role})`,
      );
    }
    const t = setTimeout(() => {
      if (cancelled) return;
      const gen = playGeneration;
      playChain = playChain.then(() => {
        if (cancelled || gen !== playGeneration || !activeVoiceSession) return;
        return playLessonSegmentMp3(seg.file, params.monitor);
      });
    }, delay);
    timers.push(t);
  };

  return { schedule, cancel };
}

function scheduleVoicePlayback(
  sessionId: string,
  lessonStartMs: number,
  prepared: PreparedSegment[],
): () => void {
  void sessionId;
  const playbackAnchorMs = resolvePlaybackAnchorMs(lessonStartMs);
  let schedulerCancel: (() => void) | null = null;

  void (async () => {
    const armed = await routeBlackholeForVoice();
    if (!armed.ok) {
      console.warn("[preply-voice] BlackHole arm:", armed.error);
      return;
    }

    const scheduler = createProgressiveVoiceScheduler({
      playbackAnchorMs,
      monitor: armed.monitor,
    });
    schedulerCancel = scheduler.cancel;

    for (const seg of prepared) {
      scheduler.schedule(seg);
    }
  })();

  return () => schedulerCancel?.();
}

export async function startPreplyLessonVoicePlayback(params: {
  messages: LessonVoiceMessage[];
  durationSec: number;
  lessonStartMs: number;
  tutorGender?: TutorVoiceGender;
  armEpoch: number;
}): Promise<
  | {
      ok: true;
      sessionId: string;
      segmentCount: number;
      mode: "voice";
      tutorGender: TutorVoiceGender;
      studentVoice: string;
    }
  | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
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
    let segments = await buildFullLessonVoiceScript(
      params.messages,
      durationSec,
    );
    if (durationSec <= 26 * 60) {
      segments = capVoiceSegmentsForTrial(segments, 180);
    }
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
    const playbackAnchorMs = resolvePlaybackAnchorMs(params.lessonStartMs);

    const armed = await routeBlackholeForVoice();
    if (!armed.ok) return armed;

    const prepared: PreparedSegment[] = [];
    let schedulerCancel: (() => void) | null = null;

    const scheduler = createProgressiveVoiceScheduler({
      playbackAnchorMs,
      monitor: armed.monitor,
      onFirstSegmentScheduled: markPreparingDone,
    });
    schedulerCancel = scheduler.cancel;

    const sessionCancel = () => {
      schedulerCancel?.();
    };

    const writeSessionManifest = async (rows: PreparedSegment[]) => {
      await writeFile(
        path.join(dir, "manifest.json"),
        JSON.stringify(
          {
            sessionId,
            durationSec,
            playbackAnchorMs,
            voices,
            segments: rows.map(({ file, ...seg }) => ({ ...seg, file })),
          },
          null,
          2,
        ),
      );
      writeFileSync(
        ACTIVE_SESSION_FILE,
        JSON.stringify({ sessionId: sessionId }),
      );
    };

    const synthesizeOne = async (i: number): Promise<boolean> => {
      if (armEpoch !== voiceArmEpoch) {
        scheduler.cancel();
        return false;
      }
      const seg = segments[i]!;
      const file = path.join(dir, `seg-${String(i).padStart(3, "0")}.mp3`);
      const withDur = await synthesizeSegment(seg, file, voices);
      const row: PreparedSegment = { ...withDur, file };
      prepared.push(row);
      scheduler.schedule(row);
      return true;
    };

    if (!(await synthesizeOne(0))) {
      return { ok: false, error: "Voice cancelled" };
    }

    activeVoiceSession = {
      sessionId,
      lessonStartMs: playbackAnchorMs,
      cancel: sessionCancel,
    };

    if (segments.length > 1) {
      void (async () => {
        try {
          for (let i = 1; i < segments.length; i++) {
            if (!(await synthesizeOne(i))) return;
          }
          if (armEpoch !== voiceArmEpoch) {
            scheduler.cancel();
            return;
          }
          await writeSessionManifest(prepared);
        } catch (e) {
          console.warn(
            "[preply-voice] background synth:",
            e instanceof Error ? e.message : e,
          );
        } finally {
          markPreparingDone();
        }
      })();
    } else {
      markPreparingDone();
      await writeSessionManifest(prepared);
    }

    return {
      ok: true,
      sessionId,
      segmentCount: segments.length,
      mode: "voice",
      tutorGender: voices.tutorGender,
      studentVoice: voices.studentVoice,
    };
  } finally {
    markPreparingDone();
  }
}

export async function stopPreplyLessonVoicePlayback(): Promise<void> {
  bumpVoiceArmEpoch();
  await killAllVoicePumpProcesses();
}

export function isPreplyLessonVoicePlaying(): boolean {
  return activeVoiceSession != null;
}

export function isPreplyLessonVoicePreparing(): boolean {
  return voicePreparingCount > 0;
}

const ROOM_TEST_GAP_SEC = 10;

/**
 * Quick room test: first ~8 voice segments from chat, starts now.
 * Plays to BlackHole (Preply mic) + Mac speakers.
 */
export async function startPreplyLessonVoiceRoomTest(params?: {
  messages?: LessonVoiceMessage[];
  durationSec?: number;
  maxSegments?: number;
  tutorGender?: TutorVoiceGender;
}): Promise<
  | {
      ok: true;
      sessionId: string;
      segmentCount: number;
      monitorOutput: string | null;
      mode: "voice_test";
    }
  | { ok: false; error: string }
> {
  if (!isBlackholeLessonAudioEnabled()) {
    return { ok: false, error: "BlackHole lesson audio disabled or not macOS" };
  }
  if (!isPreplyLessonVoiceEnabled()) {
    return { ok: false, error: "Lesson voice disabled or missing OPENAI_API_KEY" };
  }

  const durationSec = params?.durationSec ?? 25 * 60;
  const messages =
    params?.messages ??
    ([
      {
        role: "teacher" as const,
        text: "Hi, good to see you. We will use chat for drills and voice for explanations.",
        atSec: 12,
      },
      {
        role: "student" as const,
        text: "I am ready, I have the chat thread open for written answers.",
        atSec: 28,
      },
      {
        role: "teacher" as const,
        text: "Dict mutation drill: paste one line altering this literal only, my_dict = {'name': 'alex'}",
        atSec: 90,
      },
      {
        role: "student" as const,
        text: "I think I follow, I will type the steps in chat after I read the prompt.",
        atSec: 140,
      },
    ] satisfies LessonVoiceMessage[]);

  cancelActiveVoiceSession();

  let segments = buildLessonVoiceScript(messages, durationSec);
  segments = resolveNonOverlappingVoiceTimeline(segments, durationSec);
  const maxSeg = params?.maxSegments ?? 8;
  segments = segments.slice(0, maxSeg).map((s, i) => ({
    ...s,
    atSec: i * ROOM_TEST_GAP_SEC,
  }));

  const tutorGender = parseTutorVoiceGender(params?.tutorGender);
  const voices: LessonVoiceProfiles = {
    tutorGender,
    tutorVoice: resolveTutorVoice(tutorGender),
    studentVoice: pickRandomStudentVoice(tutorGender),
  };

  const sessionId = randomUUID();
  const dir = path.join(SESSION_ROOT, sessionId);
  mkdirSync(dir, { recursive: true });

  const prepared: PreparedSegment[] = [];
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i]!;
    const file = path.join(dir, `seg-${String(i).padStart(3, "0")}.mp3`);
    const withDur = await synthesizeSegment(seg, file, voices);
    prepared.push({ ...withDur, file });
  }

  const armed = await routeBlackholeForVoice();
  if (!armed.ok) return armed;

  const lessonStartMs = Date.now();
  const cancel = scheduleVoicePlayback(sessionId, lessonStartMs, prepared);

  activeVoiceSession = { sessionId, lessonStartMs, cancel };
  writeFileSync(
    ACTIVE_SESSION_FILE,
    JSON.stringify({ sessionId, mode: "voice_test" }),
  );

  return {
    ok: true,
    sessionId,
    segmentCount: prepared.length,
    monitorOutput: armed.monitor,
    mode: "voice_test",
  };
}
