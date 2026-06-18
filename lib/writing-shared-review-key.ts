import {
  isWritingCustomSetId,
  writingCustomTopicIdFromSetId,
  WRITING_CUSTOM_TEST_ID,
} from "@/lib/custom-writing-ids";
import type { IeltsSharedReviewExamType } from "@/lib/ielts-shared-reviews";

/** Shared review notes key — same for owner, guests, and /ielts-writing/view/... links. */
export function writingSharedReviewKey(
  setId: string,
  testId: string,
): { examType: IeltsSharedReviewExamType; setId: string; testId: string } {
  if (isWritingCustomSetId(setId)) {
    const topicId = writingCustomTopicIdFromSetId(setId);
    return {
      examType: "writing_custom",
      setId: topicId ?? setId,
      testId: WRITING_CUSTOM_TEST_ID,
    };
  }
  return { examType: "writing", setId, testId };
}
