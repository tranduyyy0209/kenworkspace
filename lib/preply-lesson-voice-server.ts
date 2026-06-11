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
  getMonitorOutputDevice,
  isVirtualLessonAudioEnabled,
  killAllVirtualVoicePumpProcesses,
  pumpMp3ToVirtualMic,
} from "@/lib/virtual-lesson-audio";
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
  if (!isVirtualLessonAudioEnabled()) return false;
  const flag = process.env.PREPLY_LESSON_VOICE?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

async function routeVirtualMicForVoice(): Promise<
  { ok: true; monitor: string | null } | { ok: false; error: string }
> {
  const route = await enableVirtualMicRouteOnly();
  if (!route.ok) return route;
  const monitor =
    route.monitorOutput ?? (await getMonitorOutputDevice());
  console.log("[preply-voice] mic route → virtual cable (TTS only, no noise bed)");
  return { ok: true, monitor };
}

/** Pump one dialogue mp3 into virtual mic (+ optional speaker mirror). */
async function playLessonSegmentMp3(
  filePath: string,
  monitorDevice: string | null,
): Promise<void> {
  if (!activeVoiceSession) return;
  try {
    await pumpMp3ToVirtualMic(filePath, { monitorDevice });
  } catch (e) {
    if (e instanceof Error) {
      if (e.message.includes("SIGTERM") || e.message.includes("exit null")) {
        return;
      }
      // ffmpeg audiotoolbox exit 123 — BlackHole missing / wrong device name.
      if (/exit 123\b/.test(e.message)) {
        console.warn(
          "[preply-voice] ffmpeg BlackHole unavailable (exit 123) — run npm run blackhole:setup",
        );
        return;
      }
    }
    console.warn(
      "[preply-voice] ffmpeg pump:",
      e instanceof Error ? e.message : e,
    );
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
    maxInputChars: 1000,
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
  void killAllVirtualVoicePumpProcesses();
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

/** Queue TTS back-to-back — mic stays hot; chat timeline uses atSec separately. */
function createContinuousVoiceScheduler(params: {
  monitor: string | null;
  onFirstSegmentQueued?: () => void;
}): {
  schedule: (seg: PreparedSegment) => void;
  cancel: () => void;
} {
  let cancelled = false;
  let firstQueued = false;

  const cancel = () => {
    cancelled = true;
  };

  const schedule = (seg: PreparedSegment) => {
    if (cancelled) return;
    if (!firstQueued) {
      firstQueued = true;
      params.onFirstSegmentQueued?.();
      console.log(`[preply-voice] ffmpeg TTS queue → BlackHole (${seg.role})`);
    }
    const gen = playGeneration;
    playChain = playChain
      .then(async () => {
        if (cancelled || gen !== playGeneration || !activeVoiceSession) return;
        await playLessonSegmentMp3(seg.file, params.monitor);
      })
      .catch((e) => {
        console.warn(
          "[preply-voice] play chain:",
          e instanceof Error ? e.message : e,
        );
      });
  };

  return { schedule, cancel };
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
    let segments = await buildFullLessonVoiceScript(
      params.messages,
      durationSec,
    );
    if (durationSec <= 26 * 60) {
      segments = capVoiceSegmentsForTrial(segments, 900);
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

    const armed = await routeVirtualMicForVoice();
    if (!armed.ok) return armed;

    const prepared: PreparedSegment[] = [];
    let schedulerCancel: (() => void) | null = null;

    const scheduler = createContinuousVoiceScheduler({
      monitor: armed.monitor,
      onFirstSegmentQueued: markPreparingDone,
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

    const synthConcurrency = 8;
    if (segments.length > 1) {
      void (async () => {
        try {
          let next = 1;
          const workers = Array.from(
            { length: Math.min(synthConcurrency, segments.length - 1) },
            async () => {
              while (next < segments.length) {
                const i = next++;
                if (!(await synthesizeOne(i))) return;
              }
            },
          );
          await Promise.all(workers);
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
  await killAllVirtualVoicePumpProcesses();
}

export function isPreplyLessonVoicePlaying(): boolean {
  return activeVoiceSession != null;
}

export function isPreplyLessonVoicePreparing(): boolean {
  return voicePreparingCount > 0;
}

/**
 * Room test — full AI lecture by default (use maxSegments to trim).
 * Plays to BlackHole (Preply mic) + Mac speakers.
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
      monitorOutput: string | null;
      mode: "voice_test";
    }
  | { ok: false; error: string }
> {
  if (!isVirtualLessonAudioEnabled()) {
    return { ok: false, error: "Virtual lesson audio disabled or unsupported OS" };
  }
  if (!isPreplyLessonVoiceEnabled()) {
    return { ok: false, error: "Lesson voice disabled or missing OPENAI_API_KEY" };
  }

  const durationSec = params?.durationSec ?? 50 * 60;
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

  let segments = params?.quick
    ? buildLessonVoiceScript(messages, durationSec)
    : await buildFullLessonVoiceScript(messages, durationSec);
  segments = resolveNonOverlappingVoiceTimeline(segments, durationSec);
  const maxSeg = params?.maxSegments;
  if (maxSeg != null && maxSeg > 0) {
    segments = segments.slice(0, maxSeg);
  }

  const tutorGender = parseTutorVoiceGender(params?.tutorGender);
  const voices: LessonVoiceProfiles = {
    tutorGender,
    tutorVoice: resolveTutorVoice(tutorGender),
    studentVoice: pickRandomStudentVoice(tutorGender),
  };

  const sessionId = randomUUID();
  const dir = path.join(SESSION_ROOT, sessionId);
  mkdirSync(dir, { recursive: true });

  const armed = await routeVirtualMicForVoice();
  if (!armed.ok) return armed;

  const scheduler = createContinuousVoiceScheduler({ monitor: armed.monitor });
  const prepared: PreparedSegment[] = [];
  const synthConcurrency = 8;
  let next = 0;
  const lessonStartMs = Date.now();

  const synthOne = async (i: number): Promise<void> => {
    const seg = segments[i]!;
    const file = path.join(dir, `seg-${String(i).padStart(3, "0")}.mp3`);
    const withDur = await synthesizeSegment(seg, file, voices);
    const row: PreparedSegment = { ...withDur, file };
    prepared.push(row);
    scheduler.schedule(row);
  };

  if (segments.length > 0) {
    await synthOne(0);
  }

  activeVoiceSession = {
    sessionId,
    lessonStartMs,
    cancel: () => scheduler.cancel(),
  };

  if (segments.length > 1) {
    void (async () => {
      let cursor = 1;
      const workers = Array.from(
        { length: Math.min(synthConcurrency, segments.length - 1) },
        async () => {
          while (cursor < segments.length) {
            const i = cursor++;
            await synthOne(i);
          }
        },
      );
      await Promise.all(workers);
    })();
  }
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
