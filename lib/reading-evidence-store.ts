import type { ReadingQuestionResult } from "@/lib/ielts-explanation/map-submit-results";
import {
  indexReadingQuestionResults,
  mapEngnovateSubmitResultItem,
} from "@/lib/ielts-explanation/map-submit-results";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import { getNormalizedAnswer } from "@/lib/ielts-utils";
import { engnovateReadingEvidence } from "@/lib/engnovate-reading-generated/evidence";
import type { ReadingAnswer } from "@/lib/reading-data";
import { getReadingTest } from "@/lib/reading-data";
import { computeReadingCorrectCount } from "@/lib/reading-progress";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

export type ReadingEvidenceEntry = {
  questionNumber: number;
  correctAnswer: string;
  evidenceText: string;
};

export type ReadingSubmitPayload = {
  success: true;
  correctAnswerCount: number;
  totalCount: number;
  results: ReadingQuestionResult[];
  explanationsByQuestion: Record<number, ParsedExplanation>;
  source: "bundled" | "database";
};

function testKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

function formatCorrectAnswer(expected: ReadingAnswer | undefined): string {
  if (expected === undefined) return "";
  return Array.isArray(expected) ? expected.join(" / ") : expected;
}

export function isReadingUserAnswerCorrect(
  userAnswer: string,
  expected: ReadingAnswer | undefined,
): boolean {
  const user = getNormalizedAnswer(userAnswer);
  if (expected === undefined) return false;
  if (Array.isArray(expected)) {
    return expected.some((e) => getNormalizedAnswer(e) === user);
  }
  return getNormalizedAnswer(expected) === user;
}

export function getBundledReadingEvidence(
  setId: string,
  testId: string,
): ReadingEvidenceEntry[] | null {
  const rows = engnovateReadingEvidence[testKey(setId, testId)];
  if (!rows) return null;
  return Object.entries(rows)
    .map(([qNum, row]) => ({
      questionNumber: Number(qNum),
      correctAnswer: row.correctAnswer,
      evidenceText: row.evidenceText,
    }))
    .sort((a, b) => a.questionNumber - b.questionNumber);
}

export async function getDbReadingEvidence(
  setId: string,
  testId: string,
): Promise<ReadingEvidenceEntry[] | null> {
  const db = getSupabaseServiceClient();
  if (!db) return null;

  const { data, error } = await db
    .from("reading_test_evidence")
    .select("question_number, correct_answer, evidence_text")
    .eq("set_id", setId)
    .eq("test_id", testId)
    .order("question_number");

  if (error || !data?.length) return null;

  return data.map((row) => ({
    questionNumber: row.question_number,
    correctAnswer: row.correct_answer,
    evidenceText: row.evidence_text ?? "",
  }));
}

export async function getReadingEvidenceForTest(
  setId: string,
  testId: string,
): Promise<{ entries: ReadingEvidenceEntry[]; source: "database" | "bundled" } | null> {
  const fromDb = await getDbReadingEvidence(setId, testId);
  if (fromDb?.length) {
    return { entries: fromDb, source: "database" };
  }

  const fromBundled = getBundledReadingEvidence(setId, testId);
  if (fromBundled?.length) {
    return { entries: fromBundled, source: "bundled" };
  }

  return null;
}

export function hasFullReadingEvidence(
  entries: ReadingEvidenceEntry[],
  expectedCount = 40,
): boolean {
  if (entries.length < expectedCount) return false;
  const nums = new Set(entries.map((e) => e.questionNumber));
  for (let q = 1; q <= expectedCount; q += 1) {
    if (!nums.has(q)) return false;
  }
  return true;
}

export function buildLocalReadingSubmitPayload(
  setId: string,
  testId: string,
  answers: Record<number, string>,
  evidence: ReadingEvidenceEntry[],
  source: "bundled" | "database",
): ReadingSubmitPayload | null {
  const test = getReadingTest(setId, testId);
  const correctAnswers = test?.correctAnswers;
  if (!correctAnswers) return null;

  const evidenceByQ = new Map(evidence.map((e) => [e.questionNumber, e]));
  const questionNumbers = Object.keys(correctAnswers)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const results: ReadingQuestionResult[] = questionNumbers.map((questionNumber) => {
    const expected = correctAnswers[questionNumber];
    const correctAnswer =
      evidenceByQ.get(questionNumber)?.correctAnswer ||
      formatCorrectAnswer(expected);
    const evidenceText = evidenceByQ.get(questionNumber)?.evidenceText ?? "";
    const yourAnswer = answers[questionNumber]?.trim() ?? "";
    const isCorrect = isReadingUserAnswerCorrect(yourAnswer, expected);

    return mapEngnovateSubmitResultItem(
      {
        your_answer: yourAnswer,
        correct_answer: correctAnswer,
        is_correct: isCorrect,
        explanation: evidenceText,
      },
      questionNumber,
    );
  });

  return {
    success: true,
    correctAnswerCount: computeReadingCorrectCount(answers, correctAnswers),
    totalCount: results.length,
    results,
    explanationsByQuestion: indexReadingQuestionResults(results),
    source,
  };
}
