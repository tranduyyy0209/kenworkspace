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
    answerExplanation: item.correct_answer
      ? `The answer is ${item.correct_answer}.`
      : undefined,
    reasonForCorrectness: item.is_correct
      ? undefined
      : item.your_answer?.trim()
        ? `Your answer was "${item.your_answer}". The correct answer is ${item.correct_answer}.`
        : `You did not answer. The correct answer is ${item.correct_answer}.`,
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
