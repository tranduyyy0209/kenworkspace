/**
 * Whisper fills silence with stock phrases (video captions) or repeats its own prompt, and the
 * tidy-up model has echoed its instructions. None of that was said by the learner.
 */
const NOT_SAID: RegExp[] = [
  /IELTS Speaking (examination|test)\.?/gi,
  /the candidate speaks English only\.?/gi,
  /transcribe English words only(,? verbatim)?(,? including fillers)?[.:]?/gi,
  /noisy transcript from their voice:?/gi,
  /for more (UN )?videos,? (please )?visit \S+/gi,
  /(please )?(like and )?subscribe to (the|my|our) channel\.?/gi,
  /thank(s| you) for watching[.!]?/gi,
  /(subtitles|captions|transcription) by [^.]*\.?/gi,
];

/** The transcript without what the learner did not say; "" when nothing real is left. */
export function cleanSpeakingTranscript(text: string): string {
  let out = text;
  for (const re of NOT_SAID) out = out.replace(re, " ");
  out = out.replace(/\s+/g, " ").trim();
  const words = out.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
  if (words.length === 0) return "";
  // "Okay. Okay. Okay. Okay."
  if (words.length >= 4 && new Set(words).size === 1) return "";
  return out;
}

export function isJunkSpeakingTranscript(text: string): boolean {
  return text.trim() !== "" && cleanSpeakingTranscript(text) === "";
}
