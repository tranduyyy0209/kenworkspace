/** English TTS for headwords and sentences: Kokoro voice, browser speech as fallback. */

import { resolveBrowserSpeechVoice } from "@/lib/tts-voice-preference";
import { speakKokoro, stopKokoroSpeech } from "@/lib/kokoro-speak";
import {
  flashcardHeading,
  flashcardWordWithoutGloss,
} from "@/lib/flashcard-display";

export type SpeakEnglishOptions = {
  lang?: string;
  rate?: number;
};

export function speechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function plainTextForSpeech(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, " and ")
    .replace(/&lt;/gi, "")
    .replace(/&gt;/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lemma only — strips trailing POS like `(v.)` from `forage (v.)`. */
export function headwordForSpeech(raw: string): string {
  const plain = plainTextForSpeech(raw);
  if (!plain) return "";
  return flashcardHeading(flashcardWordWithoutGloss(plain)).lemma;
}

/** Speak English text (examples, sentences). No-op when empty. */
export function speakEnglish(
  text: string,
  opts: SpeakEnglishOptions = {},
): void {
  const spoken = plainTextForSpeech(text);
  if (!spoken) return;
  if (speechSynthesisSupported()) window.speechSynthesis.cancel();
  void speakKokoro(spoken).then((ok) => {
    if (!ok) speakWithBrowser(spoken, opts);
  });
}

/** Stop whatever speakEnglish is saying. */
export function stopEnglishSpeech(): void {
  stopKokoroSpeech();
  if (speechSynthesisSupported()) window.speechSynthesis.cancel();
}

function speakWithBrowser(spoken: string, opts: SpeakEnglishOptions): void {
  if (!speechSynthesisSupported()) return;
  const utterance = new SpeechSynthesisUtterance(spoken);
  utterance.lang = opts.lang ?? "en-US";
  utterance.rate = opts.rate ?? 0.82;
  const voice = resolveBrowserSpeechVoice();
  if (voice) utterance.voice = voice;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/** Speak headword only (no part-of-speech suffix). */
export function speakEnglishHeadword(
  text: string,
  opts: SpeakEnglishOptions = {},
): void {
  speakEnglish(headwordForSpeech(text), opts);
}
