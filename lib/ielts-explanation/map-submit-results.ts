import { extractEvidenceQuotes } from "./parse-explanation";
import type { ParsedExplanation } from "./types";

export type EngnovateReadingSubmitResultItem = {
  your_answer: string;
  correct_answer: string;
  is_correct: boolean;
  explanation: string;
};

export type EngnovateReadingSubmitResponse = {
  correct_answer_count: number;
  results: EngnovateReadingSubmitResultItem[];
};

export type ReadingQuestionResult = {
  questionNumber: number;
  yourAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  explanation: ParsedExplanation;
};

export function mapEngnovateSubmitResultItem(
  item: EngnovateReadingSubmitResultItem,
  questionNumber: number,
): ReadingQuestionResult {
  const excerpt = item.explanation?.trim() ?? "";
  const parsed: ParsedExplanation = {
    questionNumber,
    answer: item.correct_answer?.trim() || undefined,
    evidenceText: excerpt || undefined,
    passageExplanation: excerpt || undefined,
    // No templated "The answer is X" / "You did not answer" lines — the card
    // already shows the answer chip; real reasoning comes from Ask AI why.
    answerExplanation: undefined,
    reasonForCorrectness: undefined,
    evidenceQuotes: extractEvidenceQuotes(excerpt),
    raw: excerpt,
  };

  return {
    questionNumber,
    yourAnswer: item.your_answer ?? "",
    correctAnswer: item.correct_answer ?? "",
    isCorrect: Boolean(item.is_correct),
    explanation: parsed,
  };
}

export function mapEngnovateSubmitResults(
  data: EngnovateReadingSubmitResponse,
): ReadingQuestionResult[] {
  return (data.results ?? []).map((item, index) =>
    mapEngnovateSubmitResultItem(item, index + 1),
  );
}

export function indexReadingQuestionResults(
  results: ReadingQuestionResult[],
): Record<number, ParsedExplanation> {
  return Object.fromEntries(
    results.map((r) => [r.questionNumber, r.explanation]),
  );
}

export function indexReadingQuestionResultsFull(
  results: ReadingQuestionResult[],
): Record<number, ReadingQuestionResult> {
  return Object.fromEntries(results.map((r) => [r.questionNumber, r]));
}
