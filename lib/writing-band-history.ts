import type { WritingFeedbackResult } from "@/lib/ielts-writing-feedback";

/** One scored attempt of a Writing task: enough to show the trend, not the whole feedback. */
export type WritingBandSnapshot = {
  at: string;
  overall: number;
  ta: number;
  cc: number;
  lr: number;
  gra: number;
  words: number;
};

/** Attempts kept per task (oldest dropped). */
export const WRITING_BAND_HISTORY_MAX = 20;

export function snapshotFromFeedback(fb: WritingFeedbackResult, words: number): WritingBandSnapshot {
  return {
    at: new Date().toISOString(),
    overall: fb.overall_band,
    ta: fb.criteria.task_achievement.band,
    cc: fb.criteria.coherence_cohesion.band,
    lr: fb.criteria.lexical_resource.band,
    gra: fb.criteria.grammatical_range.band,
    words,
  };
}

export function parseBandHistory(raw: unknown): WritingBandSnapshot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (x): x is WritingBandSnapshot =>
      Boolean(x) && typeof x === "object" && typeof (x as WritingBandSnapshot).overall === "number" && typeof (x as WritingBandSnapshot).at === "string",
  );
}

export function appendBandHistory(list: WritingBandSnapshot[], snap: WritingBandSnapshot): WritingBandSnapshot[] {
  return [...list, snap].slice(-WRITING_BAND_HISTORY_MAX);
}
