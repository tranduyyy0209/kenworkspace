import { engnovateReadingEvidence } from "@/lib/engnovate-reading-generated/evidence";
import {
  restoreReadingReviewFromStored,
  type StoredReadingExplanationEntry,
  type StoredReadingExplanationSource,
} from "@/lib/reading-progress-review";

export function readingEvidenceKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

export function getBundledReadingEvidenceRows(
  setId: string,
  testId: string,
): Record<number, { correctAnswer: string; evidenceText: string }> | null {
  const rows = engnovateReadingEvidence[readingEvidenceKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

export function hasBundledReadingEvidence(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  const rows = getBundledReadingEvidenceRows(setId, testId);
  return rows != null && Object.keys(rows).length >= minQuestions;
}

export function bundledToStoredExplanations(
  setId: string,
  testId: string,
  source: StoredReadingExplanationSource = "bundled",
): Record<number, StoredReadingExplanationEntry> | null {
  const rows = getBundledReadingEvidenceRows(setId, testId);
  if (!rows) return null;
  const out: Record<number, StoredReadingExplanationEntry> = {};
  for (const [qNum, row] of Object.entries(rows)) {
    out[Number(qNum)] = {
      correctAnswer: row.correctAnswer,
      evidence: row.evidenceText,
      source,
    };
  }
  return out;
}

export function buildReviewFromBundledEvidence(
  setId: string,
  testId: string,
  answers: Record<number, string>,
) {
  const stored = bundledToStoredExplanations(setId, testId);
  if (!stored) return null;
  return restoreReadingReviewFromStored(answers, stored);
}
