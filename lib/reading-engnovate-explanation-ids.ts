/**
 * Engnovate WordPress metadata for reading test submit + explanations.
 * Generate mappings via: npx tsx scripts/scrape-reading-engnovate-meta.ts
 */
import type { ExplanationFetchParams } from "@/lib/ielts-explanation/types";

export type ReadingEngnovateQuestionField = {
  questionNumber: number;
  sectionId: string;
  questionNumberInSection: number;
  fieldName: string;
};

export type ReadingEngnovateTestMeta = {
  postId: string;
  nonce?: string;
  /** Ordered global question fields (usually 40). */
  questions: ReadingEngnovateQuestionField[];
};

export const readingEngnovateMeta: Record<string, ReadingEngnovateTestMeta> = {
  "cambridge-20|test-4": {
    postId: "1597584",
    questions: [
      { questionNumber: 1, sectionId: "1597214", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597214_1" },
      { questionNumber: 2, sectionId: "1597214", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597214_2" },
      { questionNumber: 3, sectionId: "1597214", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597214_3" },
      { questionNumber: 4, sectionId: "1597214", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597214_4" },
      { questionNumber: 5, sectionId: "1597214", questionNumberInSection: 5, fieldName: "ielts_reading_answer_1597214_5" },
      { questionNumber: 6, sectionId: "1597214", questionNumberInSection: 6, fieldName: "ielts_reading_answer_1597214_6" },
      { questionNumber: 7, sectionId: "1597214", questionNumberInSection: 7, fieldName: "ielts_reading_answer_1597214_7" },
      { questionNumber: 8, sectionId: "1597396", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597396_1" },
      { questionNumber: 9, sectionId: "1597396", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597396_2" },
      { questionNumber: 10, sectionId: "1597396", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597396_3" },
      { questionNumber: 11, sectionId: "1597396", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597396_4" },
      { questionNumber: 12, sectionId: "1597396", questionNumberInSection: 5, fieldName: "ielts_reading_answer_1597396_5" },
      { questionNumber: 13, sectionId: "1597396", questionNumberInSection: 6, fieldName: "ielts_reading_answer_1597396_6" },
      { questionNumber: 14, sectionId: "1597456", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597456_1" },
      { questionNumber: 15, sectionId: "1597456", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597456_2" },
      { questionNumber: 16, sectionId: "1597456", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597456_3" },
      { questionNumber: 17, sectionId: "1597456", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597456_4" },
      { questionNumber: 18, sectionId: "1597471", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597471_1" },
      { questionNumber: 19, sectionId: "1597471", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597471_2" },
      { questionNumber: 20, sectionId: "1597471", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597471_3" },
      { questionNumber: 21, sectionId: "1597471", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597471_4" },
      { questionNumber: 22, sectionId: "1597471", questionNumberInSection: 5, fieldName: "ielts_reading_answer_1597471_5" },
      { questionNumber: 23, sectionId: "1597501", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597501_1" },
      { questionNumber: 24, sectionId: "1597501", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597501_2" },
      { questionNumber: 25, sectionId: "1597501", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597501_3" },
      { questionNumber: 26, sectionId: "1597501", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597501_4" },
      { questionNumber: 27, sectionId: "1597517", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597517_1" },
      { questionNumber: 28, sectionId: "1597517", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597517_2" },
      { questionNumber: 29, sectionId: "1597517", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597517_3" },
      { questionNumber: 30, sectionId: "1597517", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597517_4" },
      { questionNumber: 31, sectionId: "1597517", questionNumberInSection: 5, fieldName: "ielts_reading_answer_1597517_5" },
      { questionNumber: 32, sectionId: "1597553", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597553_1" },
      { questionNumber: 33, sectionId: "1597553", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597553_2" },
      { questionNumber: 34, sectionId: "1597553", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597553_3" },
      { questionNumber: 35, sectionId: "1597553", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597553_4" },
      { questionNumber: 36, sectionId: "1597553", questionNumberInSection: 5, fieldName: "ielts_reading_answer_1597553_5" },
      { questionNumber: 37, sectionId: "1597568", questionNumberInSection: 1, fieldName: "ielts_reading_answer_1597568_1" },
      { questionNumber: 38, sectionId: "1597568", questionNumberInSection: 2, fieldName: "ielts_reading_answer_1597568_2" },
      { questionNumber: 39, sectionId: "1597568", questionNumberInSection: 3, fieldName: "ielts_reading_answer_1597568_3" },
      { questionNumber: 40, sectionId: "1597568", questionNumberInSection: 4, fieldName: "ielts_reading_answer_1597568_4" },
    ],
  },
};

export function getReadingEngnovateMeta(
  setId: string,
  testId: string,
): ReadingEngnovateTestMeta | null {
  return readingEngnovateMeta[`${setId}|${testId}`] ?? null;
}

export function getReadingExplanationParams(
  setId: string,
  testId: string,
  partNumber: 1 | 2 | 3,
  questionNumber: number,
): ExplanationFetchParams | null {
  const meta = getReadingEngnovateMeta(setId, testId);
  if (!meta) return null;

  const field = meta.questions.find((q) => q.questionNumber === questionNumber);
  if (!field) return null;

  return {
    testId: meta.postId,
    sectionId: field.sectionId,
    partNumber,
    questionNumberInSection: field.questionNumberInSection,
    questionNumber,
    nonce: meta.nonce,
  };
}

export function buildEngnovateSubmitBody(
  meta: ReadingEngnovateTestMeta,
  answers: Record<number, string>,
  timeTakenSeconds = 0,
  nonceOverride?: string,
): URLSearchParams {
  const nonce =
    nonceOverride?.trim() ||
    meta.nonce?.trim() ||
    process.env.ENGNOVATE_READING_EXPLAIN_NONCE?.trim() ||
    "";

  const body = new URLSearchParams({
    action: "process_ielts_reading_test",
    ielts_reading_test_nonce: nonce,
    post_id: meta.postId,
    time_taken_seconds: String(Math.max(0, Math.floor(timeTakenSeconds))),
  });

  for (const q of meta.questions) {
    body.set(q.fieldName, answers[q.questionNumber]?.trim() ?? "");
  }

  return body;
}

/** @deprecated use getReadingEngnovateMeta */
export const readingEngnovateExplanationMeta = readingEngnovateMeta;
