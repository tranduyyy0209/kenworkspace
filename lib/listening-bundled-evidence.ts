import { fetchIeltsTestData, isBrowser } from "./ielts-test-data-client";
import { parseExplanation } from "./ielts-explanation/parse-explanation";
import type { ParsedExplanation } from "./ielts-explanation/types";
import { engnovateListeningContentKeys } from "./engnovate-listening-generated/keys";
import {
  getDolListeningReviewForTest,
  hasDolListeningReviewMeta,
} from "./dol-listening-review";
import type { DolListeningReviewRow } from "./dol-listening-import/types";
import {
  listeningTestKey,
  parseEngnovateListeningCorrectAnswer,
} from "./listening-answer-key";
import type { EngnovateListeningEvidenceRow } from "./engnovate-listening-generated/evidence";
import type { ListeningAnswer } from "./listening-data";

type EngnovateEvidenceMap = Record<string, Record<number, EngnovateListeningEvidenceRow>>;

let engnovateEvidenceCache: EngnovateEvidenceMap | null = null;
let engnovateEvidencePromise: Promise<EngnovateEvidenceMap> | null = null;

async function loadEngnovateListeningEvidence(): Promise<EngnovateEvidenceMap> {
  if (engnovateEvidenceCache) return engnovateEvidenceCache;
  if (!engnovateEvidencePromise) {
    engnovateEvidencePromise = import("./engnovate-listening-generated/evidence").then((m) => {
      engnovateEvidenceCache = m.engnovateListeningEvidence;
      return engnovateEvidenceCache;
    });
  }
  return engnovateEvidencePromise;
}

function getEngnovateEvidenceRows(
  setId: string,
  testId: string,
  engnovate: EngnovateEvidenceMap,
): Record<number, EngnovateListeningEvidenceRow> | null {
  const rows = engnovate[listeningTestKey(setId, testId)];
  if (!rows || Object.keys(rows).length === 0) return null;
  return rows;
}

async function getEngnovateEvidenceRowsAsync(
  setId: string,
  testId: string,
): Promise<Record<number, EngnovateListeningEvidenceRow> | null> {
  if (isBrowser()) {
    // Only this test's rows — never download every test's evidence.
    const rows = await fetchIeltsTestData<Record<number, EngnovateListeningEvidenceRow>>(
      "listening-evidence",
      setId,
      testId,
    );
    return rows && Object.keys(rows).length > 0 ? rows : null;
  }
  const engnovate = await loadEngnovateListeningEvidence();
  return getEngnovateEvidenceRows(setId, testId, engnovate);
}

/** @deprecated Prefer async helpers; Engnovate-only rows (null until evidence loaded). */
export function getBundledListeningEvidenceRows(
  _setId: string,
  _testId: string,
): Record<number, EngnovateListeningEvidenceRow> | null {
  return null;
}

export async function getBundledListeningEvidenceRowsAsync(
  setId: string,
  testId: string,
): Promise<Record<number, EngnovateListeningEvidenceRow> | null> {
  return getEngnovateEvidenceRowsAsync(setId, testId);
}

export function hasBundledListeningEvidence(
  setId: string,
  testId: string,
  minQuestions = 1,
): boolean {
  if (hasDolListeningReviewMeta(setId, testId, minQuestions)) return true;
  return engnovateListeningContentKeys.has(listeningTestKey(setId, testId));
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

function buildBundledListeningExplanations(
  setId: string,
  testId: string,
  eng: Record<number, EngnovateListeningEvidenceRow> | null,
): Record<number, ParsedExplanation> {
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

function buildBundledListeningDetailedExplanations(
  setId: string,
  testId: string,
  eng: Record<number, EngnovateListeningEvidenceRow> | null,
): Record<number, ParsedExplanation> {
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

export function bundledListeningExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  return buildBundledListeningExplanations(setId, testId, null);
}

export async function bundledListeningExplanationsAsync(
  setId: string,
  testId: string,
): Promise<Record<number, ParsedExplanation>> {
  const eng = await getEngnovateEvidenceRowsAsync(setId, testId);
  return buildBundledListeningExplanations(setId, testId, eng);
}

export function bundledListeningDetailedExplanations(
  setId: string,
  testId: string,
): Record<number, ParsedExplanation> {
  return buildBundledListeningDetailedExplanations(setId, testId, null);
}

export async function bundledListeningDetailedExplanationsAsync(
  setId: string,
  testId: string,
): Promise<Record<number, ParsedExplanation>> {
  const eng = await getEngnovateEvidenceRowsAsync(setId, testId);
  return buildBundledListeningDetailedExplanations(setId, testId, eng);
}

export async function hasBundledListeningDetailedExplanationAsync(
  setId: string,
  testId: string,
  qNum: number,
): Promise<boolean> {
  const detailed = (await bundledListeningDetailedExplanationsAsync(setId, testId))[qNum];
  return Boolean(
    detailed &&
      (detailed.answerExplanation ||
        detailed.passageExplanation ||
        detailed.reasonForCorrectness ||
        detailed.whyOthersWrong ||
        detailed.raw),
  );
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
