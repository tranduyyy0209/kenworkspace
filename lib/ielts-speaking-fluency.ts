const FILLER_RE =
  /\b(um+|uh+|er+|ah+|like|you know|i mean|sort of|kind of)\b/gi;

export type SpeakingFluencyMetrics = {
  wordCount: number;
  durationSec: number;
  wordsPerMinute: number;
  fillerCount: number;
  sentenceCount: number;
  avgWordsPerSentence: number;
};

export function computeSpeakingFluency(
  transcript: string,
  durationSec: number,
): SpeakingFluencyMetrics {
  const text = transcript.trim();
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const safeDuration = Math.max(1, durationSec);
  const wordsPerMinute = Math.round((wordCount / safeDuration) * 60);
  const fillerMatches = text.match(FILLER_RE);
  const fillerCount = fillerMatches?.length ?? 0;
  const sentences = text
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentenceCount = Math.max(1, sentences.length);
  const avgWordsPerSentence =
    Math.round((wordCount / sentenceCount) * 10) / 10;

  return {
    wordCount,
    durationSec: Math.round(safeDuration * 10) / 10,
    wordsPerMinute,
    fillerCount,
    sentenceCount,
    avgWordsPerSentence,
  };
}

export function estimateDurationFromAudioBytes(bytes: number): number {
  if (bytes <= 0) return 30;
  const kb = bytes / 1024;
  return Math.max(5, Math.min(300, Math.round(kb / 4)));
}
