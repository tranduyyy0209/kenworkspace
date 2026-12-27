import {
  plainTextForSpeech,
  speechSynthesisSupported,
  type SpeakEnglishOptions,
} from "@/lib/english-speech";
import {
  preferredOpenAiTtsVoice,
  readTtsVoicePrefs,
  resolveBrowserSpeechVoice,
} from "@/lib/tts-voice-preference";
import { kokoroTtsSupported, speakKokoro, stopKokoroSpeech, warmKokoroTts } from "@/lib/kokoro-speak";
import { fetchKokoroTtsUrl } from "@/lib/kokoro-tts-client";
import type { ExamSegment } from "@/lib/ielts-speaking-exam-segments";
import { parsePart2Cue, SPEAKING_EXAM_TIMING } from "@/lib/ielts-speaking-exam-segments";
import { uniqueMockQuestionsFromSegments } from "@/lib/ielts-speaking-mock-score";

export type PartTransitionKind =
  | "welcome_mock"
  | "welcome_part1"
  | "part2"
  | "part3"
  | "part3_after_part1"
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
  part3_after_part1:
    "We will now begin Part three. I will ask you some more detailed questions.",
};

export type ExaminerVoiceMode = "kokoro" | "browser" | "openai" | "off";

/**
 * A question as an examiner says it: voices read "/" as "slash".
 * "secondary/high school near you? [Why/Why not?]" → "secondary or high school near you? Why or why not?"
 */
export function examinerSpokenText(raw: string): string {
  return plainTextForSpeech(raw)
    .replace(/\(\s*e\.g\.?,?\s*/gi, "(for example, ")
    .replace(/\[([^\]]*)\]/g, " $1 ")
    .replace(/(\w)\(s\)/g, "$1s")
    .replace(/\??\s*\/\s*/g, " or ")
    .replace(/\.\.\.\s*or\b/g, ", or")
    .replace(/\bor (Why|To|What|Where|When|How|Who)\b/g, (_, w: string) => `or ${w.toLowerCase()}`)
    .replace(/\s+/g, " ")
    .replace(/\s+([,.?!])/g, "$1")
    .replace(/([.?!])\.(?!\.)/g, "$1")
    .trim();
}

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
  stopKokoroSpeech();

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
  await new Promise<void>((resolve) => {
    let settled = false;
    let objectUrl: string | null = null;
    let playbackTimer: ReturnType<typeof setTimeout> | null = null;
    const fetchController = new AbortController();
    let fetchTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = () => {
      if (settled) return;
      settled = true;
      clearExaminerFinish(finish);
      fetchController.abort();
      if (fetchTimer) clearTimeout(fetchTimer);
      if (playbackTimer) clearTimeout(playbackTimer);
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      if (activeExaminerAudio) {
        activeExaminerAudio.pause();
        activeExaminerAudio.src = "";
        activeExaminerAudio = null;
      }
      resolve();
    };

    registerExaminerFinish(finish);

    void (async () => {
      let res: Response;
      try {
        fetchTimer = setTimeout(
          () => fetchController.abort(),
          OPENAI_TTS_FETCH_MS,
        );
        res = await fetch("/api/ielts-speaking/examiner-tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, voice: preferredOpenAiTtsVoice() }),
          signal: fetchController.signal,
        });
      } catch {
        if (!settled) {
          clearExaminerFinish(finish);
          await speakEnglishAndWait(text, { rate, timeoutMs });
        }
        finish();
        return;
      } finally {
        if (fetchTimer) clearTimeout(fetchTimer);
      }

      if (settled) {
        finish();
        return;
      }

      let data: { audioBase64?: string; contentType?: string };
      try {
        data = await res.json();
      } catch {
        if (!settled) {
          clearExaminerFinish(finish);
          await speakEnglishAndWait(text, { rate, timeoutMs });
        }
        finish();
        return;
      }

      if (settled) {
        finish();
        return;
      }

      if (!res.ok || typeof data?.audioBase64 !== "string") {
        clearExaminerFinish(finish);
        await speakEnglishAndWait(text, { rate, timeoutMs });
        finish();
        return;
      }

      if (settled) {
        finish();
        return;
      }

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const blob = new Blob([bytes], {
        type: (data.contentType as string) || "audio/mpeg",
      });
      objectUrl = URL.createObjectURL(blob);

      if (settled) {
        finish();
        return;
      }

      const audio = new Audio(objectUrl);
      activeExaminerAudio = audio;
      audio.playbackRate = Math.min(Math.max(rate, 0.5), 1.5);
      audio.onended = finish;
      audio.onerror = finish;
      playbackTimer = setTimeout(finish, timeoutMs);
      void audio.play().catch(finish);
    })();
  });
}

/** Speak English and wait until done (or timeout). No-op when TTS unsupported. */
async function speakEnglishAndWait(
  text: string,
  opts: SpeakEnglishOptions & { timeoutMs?: number } = {},
): Promise<void> {
  if (!speechSynthesisSupported()) return;

  const spoken = plainTextForSpeech(text);
  if (!spoken) return;

  const synth = window.speechSynthesis;

  const voice = resolveBrowserSpeechVoice();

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
      utterance.rate = opts.rate ?? SPEAKING_EXAM_TIMING.examinerSpeechRate;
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
  const spoken = examinerSpokenText(script);
  if (!spoken || mode === "off") return;

  const rate = opts?.rate ?? SPEAKING_EXAM_TIMING.examinerSpeechRate;
  const timeoutMs = opts?.timeoutMs ?? 90_000;

  if (mode === "kokoro") {
    // Kokoro is natural at 1x; the browser-voice rate (slowed) would drag.
    const ok = await speakKokoro(spoken, { timeoutMs });
    if (!ok) await speakEnglishAndWait(spoken, { ...opts, rate, timeoutMs });
  } else if (mode === "openai") {
    await speakOpenAiText(spoken, timeoutMs, rate);
  } else {
    await speakEnglishAndWait(spoken, { ...opts, rate, timeoutMs });
  }
}

/** Make the voice of a coming script now (~3 s of work), so it plays without a wait. */
export function prefetchExaminerScript(script: string, voiceMode: ExaminerVoiceMode): void {
  const spoken = examinerSpokenText(script);
  if (voiceMode !== "kokoro" || !spoken) return;
  // speakExaminerScript has its own fallback when this fails.
  void fetchKokoroTtsUrl(spoken, readTtsVoicePrefs().kokoroVoice).catch(() => {});
}

/** Kokoro when the browser can run it; else global TTS prefs (OpenAI / browser). */
export async function resolveExaminerVoiceMode(): Promise<ExaminerVoiceMode> {
  if (typeof window === "undefined") return "off";
  // Same voice as the article reader everywhere; load the model early.
  if (kokoroTtsSupported()) {
    warmKokoroTts();
    return "kokoro";
  }
  const prefs = readTtsVoicePrefs();
  if (prefs.engine === "browser") {
    return speechSynthesisSupported() ? "browser" : "off";
  }

  let openAiAvailable = false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const res = await fetch("/api/ielts-speaking/examiner-tts", {
        signal: controller.signal,
      });
      const data = await res.json();
      openAiAvailable = res.ok && data?.available === true;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* fall through */
  }

  if (prefs.engine === "openai") {
    return openAiAvailable
      ? "openai"
      : speechSynthesisSupported()
        ? "browser"
        : "off";
  }

  return speechSynthesisSupported()
    ? "browser"
    : openAiAvailable
      ? "openai"
      : "off";
}

export type ExaminerSegmentOptions = {
  /** When true, skip welcome/part transition TTS. */
  skipPartIntros?: boolean;
  /** @deprecated Use skipPartIntros — kept for call sites passing the skip flag as practiceOnly. */
  practiceOnly?: boolean;
};

function introsSkipped(opts?: ExaminerSegmentOptions): boolean {
  return opts?.skipPartIntros === true || opts?.practiceOnly === true;
}

/** Skip welcome / part transitions (per-question practice or mini exam with one recording). */
export function shouldSkipExaminerIntros(
  segments: ExamSegment[],
  opts?: { singleQuestionPractice?: boolean; playPartIntro?: boolean },
): boolean {
  if (opts?.singleQuestionPractice) return !opts.playPartIntro;
  return uniqueMockQuestionsFromSegments(segments).length <= 1;
}

export function partTransitionAtIndex(
  segments: ExamSegment[],
  index: number,
  opts?: ExaminerSegmentOptions,
): PartTransitionKind | null {
  if (introsSkipped(opts)) return null;

  const seg = segments[index];
  if (!seg) return null;
  const prev = index > 0 ? segments[index - 1] : null;

  if (index === 0) {
    if (seg.kind === "part1") return "welcome_part1";
    if (seg.kind === "part2_prep") return "part2";
    if (seg.kind === "part3") return "part3_after_part1";
    return "welcome_mock";
  }
  if (seg.kind === "part2_prep" && prev?.kind !== "part2_prep") return "part2";
  if (seg.kind === "part2_speak" && prev?.kind === "part2_prep") {
    return "part2_speak_start";
  }
  if (seg.kind === "part3" && prev?.kind !== "part3") {
    const hasPart2 = segments.some(
      (s) => s.kind === "part2_prep" || s.kind === "part2_speak",
    );
    if (!hasPart2 && prev?.kind === "part1") return "part3_after_part1";
    return "part3";
  }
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

/** Part transitions / welcome — skippable via Skip button. */
export function examinerIntroScriptForSegment(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  opts?: ExaminerSegmentOptions,
): string {
  if (introsSkipped(opts)) return "";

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

  if (
    seg.kind === "part2_speak" &&
    partTransitionAtIndex(segments, segmentIndex, opts) !== "part2_speak_start"
  ) {
    parts.push(PART_INTRO.part2_speak_start);
  }

  return parts.join(" ").trim();
}

/** Question / cue card — always spoken after intro (Skip only skips intro). */
export function examinerQuestionScriptForSegment(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  opts?: ExaminerSegmentOptions,
): string {
  if (introsSkipped(opts)) {
    if (seg.kind === "part2_speak") return "";
    return questionSpeechText(seg);
  }

  if (seg.kind === "part2_prep") {
    return questionSpeechText(seg);
  }

  if (seg.kind === "part2_speak") {
    const cue = parsePart2Cue(seg.question.text);
    return `Your topic is: ${cue.question}.`;
  }

  return questionSpeechText(seg);
}

/** On-screen examiner bubble — Part 1/3 hide question text (real exam). */
export function examinerDisplayForSegment(
  seg: ExamSegment,
  segments: ExamSegment[],
  segmentIndex: number,
  opts?: ExaminerSegmentOptions,
): { text: string | null; showCueCard: boolean } {
  if (introsSkipped(opts)) {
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
