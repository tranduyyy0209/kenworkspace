import {
  engnovateListeningEvidence,
  type EngnovateListeningEvidenceRow,
} from "./engnovate-listening-generated/evidence";
import type { ListeningAnswer } from "./listening-data";

const LISTENING_QUESTION_COUNT = 40;

export function listeningTestKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

/** Split Engnovate slash variants: "verandas / verandahs" → ["verandas", "verandahs"]. */
export function parseEngnovateListeningCorrectAnswer(raw: string): ListeningAnswer {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts = trimmed.split(" / ").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts;
  return trimmed;
}

function rowToListeningAnswer(row: EngnovateListeningEvidenceRow): ListeningAnswer {
  if (row.correctAnswer.length === 0) return "";
  if (row.correctAnswer.length === 1) return row.correctAnswer[0];
  return row.correctAnswer;
}

function readLocalAnswer(
  raw: Record<number, ListeningAnswer> | undefined,
  qNum: number,
): ListeningAnswer | undefined {
  if (!raw) return undefined;
  return raw[qNum];
}

export function getBundledListeningEvidenceRows(
  setId: string,
  testId: string,
): Record<number, EngnovateListeningEvidenceRow> | null {
  const rows = engnovateListeningEvidence[listeningTestKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

export function getBundledListeningEvidenceText(
  setId: string,
  testId: string,
): Record<number, string> | null {
  const rows = getBundledListeningEvidenceRows(setId, testId);
  if (!rows) return null;
  const out: Record<number, string> = {};
  for (const [qNum, row] of Object.entries(rows)) {
    const evidence = row.evidence?.trim();
    if (evidence) out[Number(qNum)] = evidence;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function hasBundledListeningAnswers(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  const rows = getBundledListeningEvidenceRows(setId, testId);
  return rows != null && Object.keys(rows).length >= minQuestions;
}

/**
 * Resolve correct answers for a listening test.
 * Priority: bundled evidence.ts → inline answers from listening-data.ts.
 */
export function resolveListeningCorrectAnswers(
  setId: string,
  testId: string,
  localFallback?: Record<number, ListeningAnswer>,
): Record<number, ListeningAnswer> | undefined {
  const key = listeningTestKey(setId, testId);
  const fromBundled = engnovateListeningEvidence[key];
  const hasBundled = fromBundled && Object.keys(fromBundled).length > 0;
  const hasLocal = localFallback && Object.keys(localFallback).length > 0;

  if (!hasBundled && !hasLocal) {
    if (process.env.NODE_ENV === "development") {
      console.warn(
        `[listening] No correct answers for ${key} in engnovate-listening-generated/evidence.ts or listening-data.ts`,
      );
    }
    return undefined;
  }

  const resolved: Record<number, ListeningAnswer> = {};
  for (let qNum = 1; qNum <= LISTENING_QUESTION_COUNT; qNum += 1) {
    const bundledRow = fromBundled?.[qNum];
    if (bundledRow) {
      resolved[qNum] = rowToListeningAnswer(bundledRow);
      continue;
    }
    const local = readLocalAnswer(localFallback, qNum);
    if (local !== undefined) {
      resolved[qNum] = local;
    }
  }

  if (Object.keys(resolved).length === 0) {
    if (process.env.NODE_ENV === "development") {
      console.warn(`[listening] No resolved correct answers for ${key}`);
    }
    return undefined;
  }

  return resolved;
}
