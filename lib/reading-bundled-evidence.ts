import { fetchIeltsTestData, isBrowser } from "@/lib/ielts-test-data-client";
import {
  restoreReadingReviewFromStored,
  type StoredReadingExplanationEntry,
  type StoredReadingExplanationSource,
} from "@/lib/reading-progress-review";
import { engnovateReadingContentKeys } from "@/lib/engnovate-reading-generated/keys";

export function readingEvidenceKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

type EvidenceRows = Record<number, { correctAnswer: string; evidenceText: string }>;

let evidenceCache: Record<string, EvidenceRows> | null = null;
let evidencePromise: Promise<Record<string, EvidenceRows>> | null = null;

async function loadEngnovateReadingEvidence(): Promise<Record<string, EvidenceRows>> {
  if (evidenceCache) return evidenceCache;
  if (!evidencePromise) {
    evidencePromise = import("@/lib/engnovate-reading-generated/evidence").then((m) => {
      evidenceCache = m.engnovateReadingEvidence;
      return evidenceCache;
    });
  }
  return evidencePromise;
}

export function getBundledReadingEvidenceRows(
  _setId: string,
  _testId: string,
): EvidenceRows | null {
  return null;
}

export async function getBundledReadingEvidenceRowsAsync(
  setId: string,
  testId: string,
): Promise<EvidenceRows | null> {
  if (isBrowser()) {
    // Only this test's rows — never download every test's evidence.
    const rows = await fetchIeltsTestData<EvidenceRows>("reading-evidence", setId, testId);
    return rows && Object.keys(rows).length > 0 ? rows : null;
  }
  const engnovate = await loadEngnovateReadingEvidence();
  const rows = engnovate[readingEvidenceKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

export function hasBundledReadingEvidence(
  setId: string,
  testId: string,
  _minQuestions = 1,
): boolean {
  return engnovateReadingContentKeys.has(readingEvidenceKey(setId, testId));
}

export function bundledToStoredExplanations(
  setId: string,
  testId: string,
  _source: StoredReadingExplanationSource = "bundled",
): Record<number, StoredReadingExplanationEntry> | null {
  return null;
}

export async function bundledToStoredExplanationsAsync(
  setId: string,
  testId: string,
  source: StoredReadingExplanationSource = "bundled",
): Promise<Record<number, StoredReadingExplanationEntry> | null> {
  const rows = await getBundledReadingEvidenceRowsAsync(setId, testId);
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
  _setId: string,
  _testId: string,
  _answers: Record<number, string>,
) {
  return null;
}

export async function buildReviewFromBundledEvidenceAsync(
  setId: string,
  testId: string,
  answers: Record<number, string>,
) {
  const stored = await bundledToStoredExplanationsAsync(setId, testId);
  if (!stored) return null;
  return restoreReadingReviewFromStored(answers, stored);
}
