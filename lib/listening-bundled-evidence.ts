import { engnovateListeningEvidence } from "./engnovate-listening-generated/evidence";
import { parseExplanation } from "./ielts-explanation/parse-explanation";
import type { ParsedExplanation } from "./ielts-explanation/types";
import {
  listeningTestKey,
  parseEngnovateListeningCorrectAnswer,
} from "./listening-answer-store";
import type { EngnovateListeningEvidenceRow } from "./engnovate-listening-generated/evidence";
import type { ListeningAnswer } from "./listening-data";

export function getBundledListeningEvidenceRows(
  setId: string,
  testId: string,
): Record<number, EngnovateListeningEvidenceRow> | null {
  const rows = engnovateListeningEvidence[listeningTestKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

export function hasBundledListeningEvidence(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  const rows = getBundledListeningEvidenceRows(setId, testId);
  return rows != null && Object.keys(rows).length >= minQuestions;
}

export function evidenceRowToListeningAnswer(
  row: EngnovateListeningEvidenceRow,
): ListeningAnswer {
  if (Array.isArray(row.correctAnswer)) {
    if (row.correctAnswer.length === 1) return row.correctAnswer[0];
    return row.correctAnswer;
  }
  return parseEngnovateListeningCorrectAnswer(row.correctAnswer);
}

export function parsedExplanationFromEvidenceRow(
  questionNumber: number,
  row: EngnovateListeningEvidenceRow,
): ParsedExplanation {
  const answerParts = Array.isArray(row.correctAnswer)
    ? row.correctAnswer
    : [row.correctAnswer];
  const answerLabel = answerParts.join(" / ");
  const evidence = row.evidence?.trim() ?? "";
  return {
    questionNumber,
    answer: answerLabel || undefined,
    evidenceText: evidence || undefined,
    passageExplanation: evidence || undefined,
    answerExplanation: answerLabel ? `The answer is ${answerLabel}.` : undefined,
    raw: evidence || undefined,
  };
}

export function bundledListeningExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  const rows = getBundledListeningEvidenceRows(setId, testId);
  if (!rows) return {};
  const out: Record<number, ParsedExplanation> = {};
  for (const [qNum, row] of Object.entries(rows)) {
    out[Number(qNum)] = parsedExplanationFromEvidenceRow(Number(qNum), row);
  }
  return out;
}

export function bundledListeningDetailedExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  const rows = getBundledListeningEvidenceRows(setId, testId);
  if (!rows) return {};
  const out: Record<number, ParsedExplanation> = {};
  for (const [qNum, row] of Object.entries(rows)) {
    const questionNumber = Number(qNum);
    if (!row.detailedExplanation?.trim()) continue;
    out[questionNumber] = parseExplanation(row.detailedExplanation, questionNumber);
  }
  return out;
}

export function hasBundledListeningDetailedExplanation(
  setId: string,
  testId: string,
  qNum: number,
): boolean {
  const row = getBundledListeningEvidenceRows(setId, testId)?.[qNum];
  return Boolean(row?.detailedExplanation?.trim());
}
