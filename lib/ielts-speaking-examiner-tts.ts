import {
  plainTextForSpeech,
  speechSynthesisSupported,
  type SpeakEnglishOptions,
} from "@/lib/english-speech";
import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import { parsePart2Cue } from "@/lib/ielts-speaking-exam-segments";
import { uniqueMockQuestionsFromSegments } from "@/lib/ielts-speaking-mock-score";

export type PartTransitionKind =
  | "welcome_mock"
  | "welcome_part1"
  | "part2"
  | "part3"
  | "part2_speak_start";

export const PART_INTRO: Record<PartTransitionKind, string> = {
  welcome_mock:
    "Welcome to your IELTS Speaking practice test. Listen carefully to each question.",
  welcome_part1:
    "We will now begin Part one. I will ask you some questions about yourself.",
  part2:
    "That is the end of Part one. Now we move to Part two. You have one minute to prepare. Take notes if you wish. Here is your cue card.",
  part2_speak_start:
    "Your preparation time is over. Please speak for one to two minutes about this topic.",
  part3:
    "That is the end of Part two. We will now begin Part three. I will ask you some more detailed questions.",
};

export type ExaminerVoiceMode = "browser" | "openai" | "off";

let activeExaminerAudio: HTMLAudioElement | null = null;
/** Resolves the in-flight speakExaminerScript promise when stopExaminerSpeech() runs. */
let activeExaminerFinish: (() => void) | null = null;

function registerExaminerFinish(finish: () => void): void {
  activeExaminerFinish = finish;
}

function clearExaminerFinish(finish: () => void): void {
  if (activeExaminerFinish === finish) activeExaminerFinish = null;
}

export function stopExaminerSpeech(): void {
  activeExaminerFinish?.();
  activeExaminerFinish = null;

  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  if (activeExaminerAudio) {
    activeExaminerAudio.pause();
    activeExaminerAudio.src = "";
    activeExaminerAudio = null;
  }
}

const OPENAI_TTS_FETCH_MS = 25_000;

async function speakOpenAiText(
  text: string,
  timeoutMs: number,
  rate: number,
): Promise<void> {
  let res: Response;
  try {
    const controller = new AbortController();
    const fetchTimer = setTimeout(() => controller.abort(), OPENAI_TTS_FETCH_MS);
    try {
      res = await fetch("/api/ielts-speaking/examiner-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(fetchTimer);
    }
  } catch {
    await speakEnglishAndWait(text, { rate, timeoutMs });
    return;
  }

  let data: { audioBase64?: string; contentType?: string };
  try {
    data = await res.json();
  } catch {
    await speakEnglishAndWait(text, { rate, timeoutMs });
    return;
  }

  if (!res.ok || typeof data?.audioBase64 !== "string") {
    await speakEnglishAndWait(text, { rate, timeoutMs });
    return;
  }

  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], {
    type: (data.contentType as string) || "audio/mpeg",
  });
  const url = URL.createObjectURL(blob);

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearExaminerFinish(finish);
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      if (activeExaminerAudio) activeExaminerAudio = null;
      resolve();
    };

    registerExaminerFinish(finish);

    const audio = new Audio(url);
    activeExaminerAudio = audio;
    audio.playbackRate = Math.min(Math.max(rate, 0.5), 1.5);
    audio.onended = finish;
    audio.onerror = finish;
    const timer = setTimeout(finish, timeoutMs);
    void audio.play().catch(finish);
  });
}

/** Speak English and wait until done (or timeout). No-op when TTS unsupported. */
export async function speakEnglishAndWait(
  text: string,
  opts: SpeakEnglishOptions & { timeoutMs?: number } = {},
): Promise<void> {
  if (!speechSynthesisSupported()) return;

  const spoken = plainTextForSpeech(text);
  if (!spoken) return;

  const synth = window.speechSynthesis;

  const voices = await new Promise<SpeechSynthesisVoice[]>((resolve) => {
    const existing = synth.getVoices();
    if (existing.length > 0) {
      resolve(existing);
      return;
    }
    const onVoices = () => {
      synth.removeEventListener("voiceschanged", onVoices);
      resolve(synth.getVoices());
    };
    synth.addEventListener("voiceschanged", onVoices);
    setTimeout(() => {
      synth.removeEventListener("voiceschanged", onVoices);
      resolve(synth.getVoices());
    }, 400);
  });

  const voice =
    voices.find((v) => v.lang.startsWith("en-US") && v.name.includes("Google")) ??
    voices.find((v) => v.lang.startsWith("en-US") && !v.localService) ??
    voices.find((v) => v.lang.startsWith("en-US")) ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null;

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearExaminerFinish(finish);
      clearTimeout(timer);
      resolve();
    };

    registerExaminerFinish(finish);

    synth.cancel();
    const timer = setTimeout(finish, opts.timeoutMs ?? 120_000);

    window.setTimeout(() => {
      if (settled) return;
      synth.resume();
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = opts.lang ?? "en-US";
      utterance.rate = opts.rate ?? 0.9;
      if (voice) utterance.voice = voice;
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.speak(utterance);
    }, 80);
  });
}

export async function speakExaminerScript(
  script: string,
  opts?: SpeakEnglishOptions & {
    timeoutMs?: number;
    voiceMode?: ExaminerVoiceMode;
  },
): Promise<void> {
  const mode = opts?.voiceMode ?? "browser";
  const spoken = plainTextForSpeech(script);
  if (!spoken || mode === "off") return;

  const rate = opts?.rate ?? 0.88;
  const timeoutMs = opts?.timeoutMs ?? 90_000;

  if (mode === "openai") {
    await speakOpenAiText(spoken, timeoutMs, rate);
  } else {
    await speakEnglishAndWait(spoken, { ...opts, rate, timeoutMs });
  }
}

/** Prefer OpenAI voice when API key is configured; else browser TTS. */
export async function resolveExaminerVoiceMode(): Promise<ExaminerVoiceMode> {
  if (typeof window === "undefined") return "off";
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch("/api/ielts-speaking/examiner-tts", {
        signal: controller.signal,
      });
      const data = await res.json();
      if (res.ok && data?.available === true) return "openai";
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* fall through */
  }
  return speechSynthesisSupported() ? "browser" : "off";
}

export type ExaminerSegmentOptions = {
  /** Single-question practice — no welcome/part transitions; TTS is question-only. */
  practiceOnly?: boolean;
};

/** Skip welcome / part transitions (per-question practice or mini exam with one recording). */
export function shouldSkipExaminerIntros(
  segments: ExamSegment[],
  opts?: ExaminerSegmentOptions,
): boolean {
  if (opts?.practiceOnly) return true;
  return uniqueMockQuestionsFromSegments(segments).length <= 1;
}

export function partTransitionAtIndex(
  segments: ExamSegment[],
  index: number,
  opts?: ExaminerSegmentOptions,
): PartTransitionKind | null {
  if (shouldSkipExaminerIntros(segments, opts)) return null;

  const seg = segments[index];
  if (!seg) return null;
  const prev = index > 0 ? segments[index - 1] : null;

  if (index === 0) {
    return seg.kind === "part1" ? "welcome_part1" : "welcome_mock";
  }
  if (seg.kind === "part2_prep" && prev?.kind !== "part2_prep") return "part2";
  if (seg.kind === "part2_speak" && prev?.kind === "part2_prep") {
    return "part2_speak_start";
  }
  if (seg.kind === "part3" && prev?.kind !== "part3") return "part3";
  return null;
}

function questionSpeechText(seg: ExamSegment): string {
  if (seg.kind === "part2_prep" || seg.kind === "part2_speak") {
    const cue = parsePart2Cue(seg.question.text);
    const bullets =
      cue.points.length > 0
        ? ` You should say: ${cue.points.join(". ")}.`
        : "";
    return `${cue.question}.${bullets}`;
  }
  return plainTextForSpeech(seg.question.text);
}

/** Single script per segment (one OpenAI TTS request when using openai mode). */
export function examinerScriptForSegment(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  opts?: ExaminerSegmentOptions,
): string {
  if (shouldSkipExaminerIntros(segments, opts)) {
    if (seg.kind === "part2_speak") return "";
    return questionSpeechText(seg);
  }

  const parts: string[] = [];
  const transition = partTransitionAtIndex(segments, segmentIndex, opts);
  if (transition) {
    const intro = PART_INTRO[transition];
    parts.push(
      transition === "welcome_part1"
        ? `${PART_INTRO.welcome_mock} ${intro}`
        : intro,
    );
  }

  if (seg.kind === "part2_prep") {
    parts.push(questionSpeechText(seg));
    return parts.join(" ");
  }

  if (seg.kind === "part2_speak") {
    if (transition !== "part2_speak_start") {
      parts.push(PART_INTRO.part2_speak_start);
    }
    const cue = parsePart2Cue(seg.question.text);
    parts.push(`Your topic is: ${cue.question}.`);
    return parts.join(" ");
  }

  parts.push(questionSpeechText(seg));
  return parts.join(" ");
}

/** On-screen examiner bubble — Part 1/3 hide question text (real exam). */
export function examinerDisplayForSegment(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  opts?: ExaminerSegmentOptions,
): { text: string | null; showCueCard: boolean } {
  if (shouldSkipExaminerIntros(segments, opts)) {
    if (seg.kind === "part2_prep" || seg.kind === "part2_speak") {
      return { text: null, showCueCard: true };
    }
    return { text: null, showCueCard: false };
  }

  if (seg.kind === "part1" || seg.kind === "part3") {
    const transition = partTransitionAtIndex(segments, segmentIndex, opts);
    if (transition) {
      const intro =
        transition === "welcome_part1"
          ? `${PART_INTRO.welcome_mock} ${PART_INTRO.welcome_part1}`
          : PART_INTRO[transition];
      return { text: intro, showCueCard: false };
    }
    return { text: null, showCueCard: false };
  }

  if (seg.kind === "part2_prep" || seg.kind === "part2_speak") {
    return { text: null, showCueCard: true };
  }

  return { text: seg.question.text, showCueCard: false };
}
