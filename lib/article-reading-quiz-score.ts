import {
  indexReadingQuestionResultsFull,
  indexReadingQuestionResults,
  mapEngnovateSubmitResultItem,
  type ReadingQuestionResult,
} from "@/lib/ielts-explanation/map-submit-results";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import { isReadingUserAnswerCorrect } from "@/lib/reading-evidence-store";
import { countGapAnswerWords } from "@/lib/article-reading-quiz-api";
import type { ReadingAnswer } from "@/lib/reading-data";
import { rawScoreToBand } from "@/lib/listening-utils";

export function scoreArticleReadingQuiz(
  answers: Record<number, string>,
  correctAnswers: Record<number, ReadingAnswer>,
  evidenceByQuestion: Record<number, string>,
): {
  correctCount: number;
  totalCount: number;
  band: number | null;
  results: ReadingQuestionResult[];
  explanationsByQuestion: Record<number, ParsedExplanation>;
} {
  const questionNumbers = Object.keys(correctAnswers)
    .map(Number)
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const results: ReadingQuestionResult[] = questionNumbers.map((qNum) => {
    const expected = correctAnswers[qNum];
    const yourAnswer = answers[qNum]?.trim() ?? "";
    const expectedStr = Array.isArray(expected)
      ? expected.join(" / ")
      : String(expected ?? "");
    const isGapStyle =
      expectedStr.length > 0 &&
      !/^(TRUE|FALSE|NOT GIVEN)$/i.test(expectedStr) &&
      !/^[A-D]$/i.test(expectedStr);
    const tooManyWords =
      isGapStyle &&
      yourAnswer.length > 0 &&
      countGapAnswerWords(yourAnswer) > 2;
    const isCorrect =
      !tooManyWords && isReadingUserAnswerCorrect(yourAnswer, expected);
    const correctAnswerStr = expectedStr;

    return mapEngnovateSubmitResultItem(
      {
        your_answer: yourAnswer,
        correct_answer: correctAnswerStr,
        is_correct: isCorrect,
        explanation: evidenceByQuestion[qNum]?.trim() ?? "",
      },
      qNum,
    );
  });

  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalCount = results.length;
  const scaledRaw = Math.min(40, Math.round((correctCount / Math.max(totalCount, 1)) * 40));

  return {
    correctCount,
    totalCount,
    band: rawScoreToBand(scaledRaw),
    results,
    explanationsByQuestion: indexReadingQuestionResults(results),
  };
}

export function indexArticleQuizResults(
  results: ReadingQuestionResult[],
): Record<number, ReadingQuestionResult> {
  return indexReadingQuestionResultsFull(results);
}
