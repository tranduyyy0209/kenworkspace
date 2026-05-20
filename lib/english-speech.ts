/** Browser TTS for English headwords and short definitions (US). */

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

/** Speak English text (word, definition, example). No-op when unsupported or empty. */
export function speakEnglish(
  text: string,
  opts: SpeakEnglishOptions = {},
): void {
  if (!speechSynthesisSupported()) return;
  const spoken = plainTextForSpeech(text);
  if (!spoken) return;

  const utterance = new SpeechSynthesisUtterance(spoken);
  utterance.lang = opts.lang ?? "en-US";
  utterance.rate = opts.rate ?? 0.92;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}
