import type { ReadingQuestionResult } from "@/lib/ielts-explanation/map-submit-results";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import type { ReadingAnswer } from "@/lib/reading-data";
import { getNormalizedAnswer } from "@/lib/ielts-utils";

export type StoredReadingExplanationSource =
  | "engnovate_bulk_submit"
  | "bundled"
  | "database";

export type StoredReadingExplanationEntry = {
  correctAnswer: string;
  evidence: string;
  source: StoredReadingExplanationSource;
};

export function serializeCorrectAnswersForDb(
  correctAnswers: Record<number, ReadingAnswer>,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [key, value] of Object.entries(correctAnswers)) {
    out[String(key)] = value;
  }
  return out;
}

export function parseCorrectAnswersFromDb(
  raw: unknown,
): Record<number, ReadingAnswer> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<number, ReadingAnswer> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const qNum = Number(key);
    if (!Number.isFinite(qNum)) continue;
    if (typeof value === "string") {
      out[qNum] = value;
    } else if (
      Array.isArray(value) &&
      value.every((item) => typeof item === "string")
    ) {
      out[qNum] = value;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function parseStoredExplanationEntry(
  raw: unknown,
): StoredReadingExplanationEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const correctAnswer =
    typeof row.correctAnswer === "string" ? row.correctAnswer.trim() : "";
  const evidence = typeof row.evidence === "string" ? row.evidence.trim() : "";
  const source = row.source;
  if (!correctAnswer && !evidence) return null;
  const validSource: StoredReadingExplanationSource =
    source === "bundled" || source === "database"
      ? source
      : "engnovate_bulk_submit";
  return { correctAnswer, evidence, source: validSource };
}

export function parseStoredExplanationsFromDb(
  raw: unknown,
): Record<number, StoredReadingExplanationEntry> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<number, StoredReadingExplanationEntry> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const qNum = Number(key);
    if (!Number.isFinite(qNum)) continue;
    const entry = parseStoredExplanationEntry(value);
    if (entry) out[qNum] = entry;
  }
  return out;
}

export function serializeStoredExplanationsForDb(
  stored: Record<number, StoredReadingExplanationEntry>,
): Record<string, StoredReadingExplanationEntry> {
  const out: Record<string, StoredReadingExplanationEntry> = {};
  for (const [qNum, entry] of Object.entries(stored)) {
    out[String(qNum)] = entry;
  }
  return out;
}

export function storedReviewFromSubmitResults(
  results: ReadingQuestionResult[],
  source: StoredReadingExplanationSource = "engnovate_bulk_submit",
): Record<number, StoredReadingExplanationEntry> {
  const out: Record<number, StoredReadingExplanationEntry> = {};
  for (const row of results) {
    const evidence =
      row.explanation?.evidenceText?.trim() ||
      row.explanation?.passageExplanation?.trim() ||
      row.explanation?.raw?.trim() ||
      "";
    out[row.questionNumber] = {
      correctAnswer: row.correctAnswer?.trim() ?? "",
      evidence,
      source,
    };
  }
  return out;
}

export function mapSubmitSourceToStoredSource(
  source: "bundled" | "database" | "engnovate" | undefined,
): StoredReadingExplanationSource {
  if (source === "bundled") return "bundled";
  if (source === "database") return "database";
  return "engnovate_bulk_submit";
}

export function parsedExplanationsFromStored(
  stored: Record<number, StoredReadingExplanationEntry>,
): Record<number, ParsedExplanation> {
  const out: Record<number, ParsedExplanation> = {};
  for (const [qNum, row] of Object.entries(stored)) {
    const questionNumber = Number(qNum);
    const evidence = row.evidence.trim();
    out[questionNumber] = {
      questionNumber,
      answer: row.correctAnswer || undefined,
      evidenceText: evidence || undefined,
      passageExplanation: evidence || undefined,
      answerExplanation: row.correctAnswer
        ? `The answer is ${row.correctAnswer}.`
        : undefined,
      raw: evidence || undefined,
    };
  }
  return out;
}

function isUserAnswerCorrectForStored(
  userAnswer: string,
  correctAnswer: string,
): boolean {
  const user = getNormalizedAnswer(userAnswer);
  const parts = correctAnswer
    .split("/")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    return parts.some((part) => getNormalizedAnswer(part) === user);
  }
  return getNormalizedAnswer(correctAnswer) === user;
}

export function submitResultsFromStoredReview(
  answers: Record<number, string>,
  stored: Record<number, StoredReadingExplanationEntry>,
): Record<number, ReadingQuestionResult> {
  const out: Record<number, ReadingQuestionResult> = {};
  for (const [qNum, row] of Object.entries(stored)) {
    const questionNumber = Number(qNum);
    const yourAnswer = answers[questionNumber]?.trim() ?? "";
    const isCorrect = isUserAnswerCorrectForStored(yourAnswer, row.correctAnswer);
    const explanation = parsedExplanationsFromStored({ [questionNumber]: row })[
      questionNumber
    ];
    out[questionNumber] = {
      questionNumber,
      yourAnswer,
      correctAnswer: row.correctAnswer,
      isCorrect,
      explanation,
    };
  }
  return out;
}

export function restoreReadingReviewFromStored(
  answers: Record<number, string>,
  stored: Record<number, StoredReadingExplanationEntry>,
): {
  explanationsByQuestion: Record<number, ParsedExplanation>;
  submitResultsByQuestion: Record<number, ReadingQuestionResult>;
} {
  return {
    explanationsByQuestion: parsedExplanationsFromStored(stored),
    submitResultsByQuestion: submitResultsFromStoredReview(answers, stored),
  };
}
