const FILLER_RE =
  /\b(um+|uh+|er+|ah+|like|you know|i mean|sort of|kind of)\b/gi;

export type SpeakingFluencyMetrics = {
  wordCount: number;
  durationSec: number;
  wordsPerMinute: number;
  fillerCount: number;
  sentenceCount: number;
  avgWordsPerSentence: number;
  /** From the recording itself (Whisper word timings), when there was one. */
  speech?: SpeechMetrics;
};

/** Hesitation measured on the recording: fillers kept by Whisper and silences between words. */
export type SpeechMetrics = {
  /** "um" → 3, "uh" → 1, "you know" → 2 … */
  fillers: Record<string, number>;
  fillerCount: number;
  /** Silences between words of 1.2 s or more. */
  pauseCount: number;
  /** Of those, 2.5 s or more. */
  longPauseCount: number;
  longestPauseSec: number;
  /** Silence before the first word. */
  startDelaySec: number;
  /** Words said twice in a row ("I I think"), a sign of restarting. */
  repeats: number;
  /** When the last word ended: the real length of the answer. Missing on older recordings. */
  endSec?: number;
};

const PAUSE_SEC = 1.2;
const LONG_PAUSE_SEC = 2.5;

const SPEECH_FILLERS: [string, RegExp][] = [
  ["um", /^u+m+$|^h?m+$|^hmm+$/],
  ["uh", /^u+h+$|^a+h+$|^e+r+m*$|^e+h+$/],
  ["like", /^like$/],
  ["you know", /^you know$/],
  ["I mean", /^i mean$/],
  ["sort of", /^(sort|kind) of$/],
  ["actually", /^actually$/],
  ["basically", /^basically$/],
];

/** Metrics from Whisper's word list (with start / end seconds). */
export function computeSpeechMetrics(words: { word: string; start: number; end: number }[]): SpeechMetrics {
  const clean = words
    .map((w) => ({ ...w, w: w.word.toLowerCase().replace(/[^a-z']/g, "") }))
    .filter((w) => w.w);
  const fillers: Record<string, number> = {};
  let repeats = 0;
  for (let i = 0; i < clean.length; i++) {
    const one = clean[i]!.w;
    const two = i + 1 < clean.length ? `${one} ${clean[i + 1]!.w}` : "";
    let hit = SPEECH_FILLERS.find(([, re]) => two && re.test(two));
    if (hit) {
      // "like" as a verb ("I like it") is not a filler: only count it alone.
      fillers[hit[0]] = (fillers[hit[0]] ?? 0) + 1;
      i++;
      continue;
    }
    hit = SPEECH_FILLERS.find(([, re]) => re.test(one));
    if (hit && !(hit[0] === "like" && /^(i|you|we|they|would|really|don't|didn't|do|also|to)$/.test(clean[i - 1]?.w ?? ""))) {
      fillers[hit[0]] = (fillers[hit[0]] ?? 0) + 1;
    }
    if (i > 0 && one === clean[i - 1]!.w && one.length > 0 && !hit) repeats++;
  }
  let pauseCount = 0;
  let longPauseCount = 0;
  let longestPauseSec = 0;
  for (let i = 1; i < clean.length; i++) {
    const gap = clean[i]!.start - clean[i - 1]!.end;
    if (gap >= PAUSE_SEC) pauseCount++;
    if (gap >= LONG_PAUSE_SEC) longPauseCount++;
    if (gap > longestPauseSec) longestPauseSec = gap;
  }
  return {
    fillers,
    fillerCount: Object.values(fillers).reduce((a, b) => a + b, 0),
    pauseCount,
    longPauseCount,
    longestPauseSec: Math.round(longestPauseSec * 10) / 10,
    startDelaySec: Math.round((clean[0]?.start ?? 0) * 10) / 10,
    repeats,
    ...(clean.length ? { endSec: Math.round(clean[clean.length - 1]!.end * 10) / 10 } : {}),
  };
}

export function computeSpeakingFluency(
  transcript: string,
  durationSec: number,
  speech?: SpeechMetrics | null,
): SpeakingFluencyMetrics {
  const text = transcript.trim();
  const words = text ? text.split(/\s+/).filter(Boolean) : [];
  const wordCount = words.length;
  const safeDuration = Math.max(1, durationSec);
  const wordsPerMinute = Math.round((wordCount / safeDuration) * 60);
  const fillerMatches = text.match(FILLER_RE);
  // The recording's count wins: the tidied transcript has the "um"s taken out.
  const fillerCount = speech ? speech.fillerCount : (fillerMatches?.length ?? 0);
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
    ...(speech ? { speech } : {}),
  };
}

export function estimateDurationFromAudioBytes(bytes: number): number {
  if (bytes <= 0) return 30;
  const kb = bytes / 1024;
  return Math.max(5, Math.min(300, Math.round(kb / 4)));
}
