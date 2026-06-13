import { engnovateListeningEvidence } from "./engnovate-listening-generated/evidence";
import { parseExplanation } from "./ielts-explanation/parse-explanation";
import type { ParsedExplanation } from "./ielts-explanation/types";
import {
  getDolListeningReviewForTest,
  hasDolListeningReviewMeta,
} from "./dol-listening-review";
import type { DolListeningReviewRow } from "./dol-listening-import/types";
import {
  listeningTestKey,
  parseEngnovateListeningCorrectAnswer,
} from "./listening-answer-store";
import type { EngnovateListeningEvidenceRow } from "./engnovate-listening-generated/evidence";
import type { ListeningAnswer } from "./listening-data";

function getEngnovateEvidenceRows(
  setId: string,
  testId: string,
): Record<number, EngnovateListeningEvidenceRow> | null {
  const rows = engnovateListeningEvidence[listeningTestKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

/** @deprecated Prefer merged helpers below; Engnovate-only rows. */
export function getBundledListeningEvidenceRows(
  setId: string,
  testId: string,
): Record<number, EngnovateListeningEvidenceRow> | null {
  return getEngnovateEvidenceRows(setId, testId);
}

export function hasBundledListeningEvidence(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  if (hasDolListeningReviewMeta(setId, testId, minQuestions)) return true;
  const rows = getEngnovateEvidenceRows(setId, testId);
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

function parsedExplanationFromEngnovateRow(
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

function parsedExplanationFromDolRow(
  questionNumber: number,
  row: DolListeningReviewRow,
): ParsedExplanation {
  const answer = row.answer.filter(Boolean).join(" / ");
  const evidence = row.evidence?.trim() ?? "";
  const keywordBlock = row.keyword.filter(Boolean).join("\n");
  const trapBlock = row.trap.filter(Boolean).join("\n");
  return {
    questionNumber,
    answer: answer || undefined,
    evidenceText: evidence || undefined,
    passageExplanation: evidence || undefined,
    answerExplanation: answer ? `The answer is ${answer}.` : undefined,
    reasonForCorrectness: keywordBlock || undefined,
    whyOthersWrong: trapBlock || undefined,
    raw: [evidence, keywordBlock, trapBlock].filter(Boolean).join("\n\n") || undefined,
  };
}

function pickRicherEvidence(
  eng?: string,
  dol?: string,
): string | undefined {
  const e = eng?.trim();
  const d = dol?.trim();
  if (d && (!e || d.length >= e.length)) return d;
  return e || d || undefined;
}

function mergeBasicExplanation(
  eng: ParsedExplanation | null,
  dol: ParsedExplanation | null,
  qNum: number,
): ParsedExplanation | null {
  if (!eng && !dol) return null;
  if (!eng) return dol;
  if (!dol) return eng;

  const evidence = pickRicherEvidence(eng.evidenceText, dol.evidenceText);
  return {
    questionNumber: qNum,
    answer: dol.answer || eng.answer,
    evidenceText: evidence,
    passageExplanation: evidence,
    answerExplanation: eng.answerExplanation || dol.answerExplanation,
    reasonForCorrectness: eng.reasonForCorrectness || dol.reasonForCorrectness,
    whyOthersWrong: eng.whyOthersWrong || dol.whyOthersWrong,
    raw: dol.raw || eng.raw,
  };
}

function parsedDetailedFromDolRow(
  questionNumber: number,
  row: DolListeningReviewRow,
): ParsedExplanation | null {
  const keywordBlock = row.keyword.filter(Boolean).join("\n");
  const trapBlock = row.trap.filter(Boolean).join("\n");
  if (!keywordBlock && !trapBlock) return null;
  return {
    questionNumber,
    reasonForCorrectness: keywordBlock || undefined,
    whyOthersWrong: trapBlock || undefined,
    raw: [keywordBlock, trapBlock].filter(Boolean).join("\n\n"),
  };
}

function mergeDetailedExplanation(
  eng: ParsedExplanation | null,
  dol: ParsedExplanation | null,
): ParsedExplanation | null {
  if (!eng && !dol) return null;
  if (!eng) return dol;
  if (!dol) return eng;

  const whyParts = [eng.whyOthersWrong, dol.whyOthersWrong].filter(Boolean);
  return {
    ...eng,
    reasonForCorrectness: eng.reasonForCorrectness || dol.reasonForCorrectness,
    whyOthersWrong: whyParts.length ? whyParts.join("\n\n") : undefined,
    raw: eng.raw || dol.raw,
  };
}

function mergedQuestionNumbers(
  eng: Record<number, EngnovateListeningEvidenceRow> | null,
  dol: Record<number, DolListeningReviewRow> | null,
): number[] {
  const nums = new Set<number>();
  if (eng) {
    for (const k of Object.keys(eng)) nums.add(Number(k));
  }
  if (dol) {
    for (const k of Object.keys(dol)) nums.add(Number(k));
  }
  return [...nums].sort((a, b) => a - b);
}

export function bundledListeningExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  const eng = getEngnovateEvidenceRows(setId, testId);
  const dol = getDolListeningReviewForTest(setId, testId);
  const out: Record<number, ParsedExplanation> = {};

  for (const qNum of mergedQuestionNumbers(eng, dol)) {
    const engExp = eng?.[qNum]
      ? parsedExplanationFromEngnovateRow(qNum, eng[qNum]!)
      : null;
    const dolExp = dol?.[qNum]
      ? parsedExplanationFromDolRow(qNum, dol[qNum]!)
      : null;
    const merged = mergeBasicExplanation(engExp, dolExp, qNum);
    if (merged) out[qNum] = merged;
  }
  return out;
}

export function bundledListeningDetailedExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  const eng = getEngnovateEvidenceRows(setId, testId);
  const dol = getDolListeningReviewForTest(setId, testId);
  const out: Record<number, ParsedExplanation> = {};

  for (const qNum of mergedQuestionNumbers(eng, dol)) {
    let engDetailed: ParsedExplanation | null = null;
    const engRow = eng?.[qNum];
    if (engRow?.detailedExplanation?.trim()) {
      engDetailed = parseExplanation(engRow.detailedExplanation, qNum);
    }

    const dolDetailed = dol?.[qNum]
      ? parsedDetailedFromDolRow(qNum, dol[qNum]!)
      : null;

    const merged = mergeDetailedExplanation(engDetailed, dolDetailed);
    if (merged) out[qNum] = merged;
  }
  return out;
}

export function hasBundledListeningDetailedExplanation(
  setId: string,
  testId: string,
  qNum: number,
): boolean {
  const detailed = bundledListeningDetailedExplanations(setId, testId)[qNum];
  return Boolean(
    detailed &&
      (detailed.answerExplanation ||
        detailed.passageExplanation ||
        detailed.reasonForCorrectness ||
        detailed.whyOthersWrong ||
        detailed.raw),
  );
}

export function parsedExplanationFromEvidenceRow(
  questionNumber: number,
  row: EngnovateListeningEvidenceRow,
): ParsedExplanation {
  return parsedExplanationFromEngnovateRow(questionNumber, row);
}
