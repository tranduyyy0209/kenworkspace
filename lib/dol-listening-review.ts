import { dolListeningReviewMeta } from "./dol-listening-generated/review-meta";
import type { DolListeningReviewRow } from "./dol-listening-import/types";

export function getDolListeningReviewRow(
  setId: string,
  testId: string,
  qNum: number,
): DolListeningReviewRow | null {
  const key = `${setId}|${testId}`;
  return dolListeningReviewMeta[key]?.[qNum] ?? null;
}

export function hasDolListeningReviewMeta(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  const key = `${setId}|${testId}`;
  const rows = dolListeningReviewMeta[key];
  return rows != null && Object.keys(rows).length >= minQuestions;
}

export function getDolListeningReviewForTest(
  setId: string,
  testId: string,
): Record<number, DolListeningReviewRow> | null {
  const key = `${setId}|${testId}`;
  const rows = dolListeningReviewMeta[key];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

/** Dol per-question audio seek (seconds) — overrides Whisper when present. */
export function getDolAnswerSeekTimes(
  setId: string,
  testId: string,
): Record<number, number> {
  const rows = getDolListeningReviewForTest(setId, testId);
  if (!rows) return {};
  const out: Record<number, number> = {};
  for (const [qNum, row] of Object.entries(rows)) {
    const start = row.audioClip?.[0];
    if (start != null && Number.isFinite(start)) {
      out[Number(qNum)] = start;
    }
  }
  return out;
}
