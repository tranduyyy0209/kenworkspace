import OpenAI from "openai";
import { computeSpeechMetrics, type SpeechMetrics } from "@/lib/ielts-speaking-fluency";

const REFINE_MODEL =
  process.env.IELTS_SPEAK_REFINE_MODEL?.trim() ||
  process.env.OPENAI_MODEL?.trim() ||
  "gpt-4.1-mini";

export type TranscribeAudioResult = {
  raw: string;
  text: string;
  durationSec: number;
  /** Fillers and pauses, from Whisper's word timings (null when it gave none). */
  speech: SpeechMetrics | null;
};

/** Whisper often invents paragraphs on silence / sub-second clips. */
export function isLikelySilentHallucination(
  durationSec: number,
  text: string,
): boolean {
  const t = text.trim();
  if (!t) return false;
  const words = t.split(/\s+/).filter(Boolean).length;
  const dur = Math.max(0, durationSec);
  const wps = words / Math.max(0.25, dur);
  if (dur < 1.5 && words >= 5) return true;
  if (dur < 2.5 && words >= 20) return true;
  if (dur < 4 && words >= 45) return true;
  if (dur < 3 && wps > 7) return true;
  if (/thank you for watching|subscribe to the channel/i.test(t) && dur < 8) {
    return true;
  }
  return false;
}

/**
 * The filler words in the prompt make Whisper keep "um" / "uh" instead of
 * cleaning them away, so they can be counted (the tidy-up pass removes them
 * from the text that is scored).
 */
const WHISPER_EN_PROMPT =
  "IELTS Speaking examination. The candidate speaks English only. Transcribe English words only, verbatim, including fillers: Umm, let me think, uh... like, hmm. Okay, so, um, I mean, er, you know.";

export class SpeakingNoSpeechError extends Error {
  readonly code = "no_speech" as const;
  constructor() {
    super("no_speech_detected");
    this.name = "SpeakingNoSpeechError";
  }
}

export class SpeakingNonEnglishError extends Error {
  readonly code = "non_english" as const;
  constructor() {
    super("non_english_detected");
    this.name = "SpeakingNonEnglishError";
  }
}

/** Reject obvious Vietnamese/CJK when Whisper was forced to English. */
export function transcriptLooksNonEnglish(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  const vietnamese =
    /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổễơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]/gu;
  const viMatches = t.match(vietnamese);
  if (viMatches && viMatches.length >= 3) return true;
  if (viMatches && viMatches.length / Math.max(1, t.length) > 0.06) return true;
  if (/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(t)) return true;
  return false;
}

export async function refineIeltsTranscript(
  openai: OpenAI,
  raw: string,
): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (process.env.IELTS_SPEAK_SKIP_REFINE === "1") {
    return trimmed;
  }
  const completion = await openai.chat.completions.create({
    model: REFINE_MODEL,
    temperature: 0.12,
    max_tokens: 2000,
    messages: [
      {
        role: "system",
        content: `You fix automatic speech-to-text for an IELTS Speaking answer. The learner spoke English.

=== MUST FOLLOW ===
1) FIDELITY FIRST: The text must reflect what they actually said—their ideas, order, and rough length. Do NOT add sentences, examples, opinions, or facts they did not say. Do NOT rewrite into a Band-9 sample answer.

2) FIX REAL ERRORS: Correct clear ASR mistakes (wrong homophones, words merged/split wrong, obvious mishearings). Remove obvious stutters/false starts if duplicated. Add light punctuation so it reads naturally.

3) DO NOT "UPGRADE" THEM: Do not replace their simple words with fancy synonyms. Do not fix grammar in a way that changes how they chose to say something. Do not shorten into a summary.

4) SLIGHT LEEWAY ("friendly polish"): Only when two wordings are equally plausible from the noisy text, you may pick the one that sounds slightly clearer or a bit more natural in English—still the same meaning, no new content.

Output: English only. No quotation marks around everything, no "Here is…", no notes.`,
      },
      {
        role: "user",
        content: `Noisy transcript from their voice:\n\n${trimmed}`,
      },
    ],
  });
  const out = completion.choices[0]?.message?.content?.trim();
  return out && out.length > 0 ? out : trimmed;
}

async function runWhisper(
  openai: OpenAI,
  file: File,
): Promise<{ raw: string; durationSec?: number; speech: SpeechMetrics | null }> {
  try {
    const verbose = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      language: "en",
      response_format: "verbose_json",
      timestamp_granularities: ["word"],
      prompt: WHISPER_EN_PROMPT,
    });
    const words = Array.isArray(verbose.words) ? verbose.words : [];
    return {
      raw: verbose.text ?? "",
      durationSec:
        typeof verbose.duration === "number" && verbose.duration > 0
          ? verbose.duration
          : undefined,
      speech: words.length >= 3 ? computeSpeechMetrics(words) : null,
    };
  } catch (firstErr) {
    try {
      const simple = await openai.audio.transcriptions.create({
        file,
        model: "whisper-1",
        language: "en",
        response_format: "json",
        prompt: WHISPER_EN_PROMPT,
      });
      return { raw: simple.text ?? "", speech: null };
    } catch {
      throw firstErr;
    }
  }
}

export async function transcribeSpeakingAudio(
  openai: OpenAI,
  file: File,
  fallbackDurationSec: number,
): Promise<TranscribeAudioResult> {
  let durationSec = fallbackDurationSec;
  const { raw, durationSec: whisperDur, speech } = await runWhisper(openai, file);
  if (whisperDur != null) durationSec = whisperDur;

  const trimmedRaw = raw.trim();
  if (!trimmedRaw) {
    throw new SpeakingNoSpeechError();
  }
  if (isLikelySilentHallucination(durationSec, trimmedRaw)) {
    throw new SpeakingNoSpeechError();
  }
  if (transcriptLooksNonEnglish(trimmedRaw)) {
    throw new SpeakingNonEnglishError();
  }

  let text = trimmedRaw;
  if (durationSec >= 2.5) {
    try {
      text = await refineIeltsTranscript(openai, trimmedRaw);
    } catch {
      text = trimmedRaw;
    }
  }
  if (isLikelySilentHallucination(durationSec, text)) {
    throw new SpeakingNoSpeechError();
  }
  if (transcriptLooksNonEnglish(text)) {
    throw new SpeakingNonEnglishError();
  }

  return { raw: trimmedRaw, text, durationSec, speech };
}
