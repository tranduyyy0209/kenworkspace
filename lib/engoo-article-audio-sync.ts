import type { EngooArticleTimedSentence } from "@/lib/engoo-types";

/** End of the stacked metadata timeline (seconds). */
export function getArticleTimedTimelineEnd(
  sentences: Pick<EngooArticleTimedSentence, "endTime">[],
): number {
  if (!sentences.length) return 0;
  return sentences[sentences.length - 1]!.endTime;
}

/**
 * Engoo provides per-sentence durations; the combined MP3 is often longer
 * (pauses, title padding). Scale playback position so highlights track speech.
 */
export function mapAudioTimeToArticleTimeline(
  audioTime: number,
  audioDuration: number,
  timelineEndSec: number,
): number {
  if (!Number.isFinite(audioTime) || audioTime < 0) return 0;
  if (
    !Number.isFinite(audioDuration) ||
    audioDuration <= 0 ||
    !Number.isFinite(timelineEndSec) ||
    timelineEndSec <= 0
  ) {
    return audioTime;
  }
  const ratio = timelineEndSec / audioDuration;
  if (Math.abs(ratio - 1) < 0.02) return audioTime;
  return audioTime * ratio;
}

export function findActiveArticleSentenceIndex(
  timelineTime: number,
  sentences: EngooArticleTimedSentence[],
): number {
  if (!sentences.length) return -1;
  let found = -1;
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i]!;
    const endPad = i === sentences.length - 1 ? 0.08 : 0;
    if (timelineTime >= s.startTime && timelineTime < s.endTime + endPad) {
      found = s.index;
      break;
    }
  }
  return found;
}
