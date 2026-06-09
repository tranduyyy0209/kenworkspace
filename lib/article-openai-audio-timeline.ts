import {
  buildArticleListenTimeline,
  mapTtsChunksToSentenceRanges,
  type ArticleListenTimedSentence,
} from "@/lib/article-tts-text";

export type OpenAiChunkTiming = {
  chunkIndex: number;
  startTime: number;
  duration: number;
  sentenceStart: number;
  sentenceEnd: number;
};

/** Read MP3 duration from a blob without attaching it to the visible player. */
export function probeAudioBlobDuration(blob: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const audio = new Audio();
    const finish = (sec: number) => {
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
      resolve(sec);
    };
    audio.addEventListener(
      "loadedmetadata",
      () => {
        finish(
          Number.isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : 0,
        );
      },
      { once: true },
    );
    audio.addEventListener("error", () => finish(0), { once: true });
    audio.src = url;
  });
}

export function buildOpenAiChunkTimings(
  allSentences: string[],
  chunkTexts: string[],
  chunkDurations: number[],
  estimateDuration: (chunkIndex: number) => number,
): OpenAiChunkTiming[] {
  const ranges = mapTtsChunksToSentenceRanges(allSentences, chunkTexts);
  const timings: OpenAiChunkTiming[] = [];
  let cursor = 0;

  for (let i = 0; i < chunkTexts.length; i += 1) {
    const duration =
      chunkDurations[i] && chunkDurations[i]! > 0
        ? chunkDurations[i]!
        : estimateDuration(i);
    const range = ranges[i] ?? { start: 0, end: 0 };
    timings.push({
      chunkIndex: i,
      startTime: cursor,
      duration,
      sentenceStart: range.start,
      sentenceEnd: range.end,
    });
    cursor += duration;
  }

  return timings;
}

/** Global sentence timeline from real (or estimated) per-chunk MP3 durations. */
export function buildOpenAiGlobalSentenceTimeline(
  allSentences: string[],
  chunkTexts: string[],
  chunkDurations: number[],
  estimateDuration: (chunkIndex: number) => number,
): ArticleListenTimedSentence[] {
  const chunkTimings = buildOpenAiChunkTimings(
    allSentences,
    chunkTexts,
    chunkDurations,
    estimateDuration,
  );
  const global: ArticleListenTimedSentence[] = [];

  for (const chunk of chunkTimings) {
    if (chunk.sentenceEnd <= chunk.sentenceStart) continue;
    const sentences = allSentences.slice(chunk.sentenceStart, chunk.sentenceEnd);
    const local = buildArticleListenTimeline(sentences, chunk.duration);
    for (const row of local) {
      global.push({
        index: chunk.sentenceStart + row.index,
        text: row.text,
        startTime: chunk.startTime + row.startTime,
        endTime: chunk.startTime + row.endTime,
      });
    }
  }

  return global;
}

export function getOpenAiTimelineDuration(
  chunkTexts: string[],
  chunkDurations: number[],
  estimateDuration: (chunkIndex: number) => number,
): number {
  if (!chunkTexts.length) return 0;
  let total = 0;
  for (let i = 0; i < chunkTexts.length; i += 1) {
    total +=
      chunkDurations[i] && chunkDurations[i]! > 0
        ? chunkDurations[i]!
        : estimateDuration(i);
  }
  return Math.max(0, total);
}

export function globalTimeToChunkPosition(
  globalTime: number,
  allSentences: string[],
  chunkTexts: string[],
  chunkDurations: number[],
  estimateDuration: (chunkIndex: number) => number,
): { chunkIndex: number; localTime: number } {
  const timings = buildOpenAiChunkTimings(
    allSentences,
    chunkTexts,
    chunkDurations,
    estimateDuration,
  );
  let remaining = Math.max(0, globalTime);

  for (let i = 0; i < timings.length; i += 1) {
    const chunk = timings[i]!;
    if (remaining <= chunk.duration || i === timings.length - 1) {
      return {
        chunkIndex: chunk.chunkIndex,
        localTime: Math.max(
          0,
          Math.min(remaining, Math.max(0, chunk.duration - 0.05)),
        ),
      };
    }
    remaining -= chunk.duration;
  }

  return { chunkIndex: 0, localTime: 0 };
}

export function findSentenceAtGlobalTime(
  globalTime: number,
  timeline: ArticleListenTimedSentence[],
): number {
  if (!timeline.length) return -1;
  let found = -1;
  for (const row of timeline) {
    const endPad =
      row.index === timeline[timeline.length - 1]!.index ? 0.08 : 0;
    if (globalTime >= row.startTime && globalTime < row.endTime + endPad) {
      found = row.index;
      break;
    }
  }
  return found;
}
