import { top200Universities2011Guide } from "./guides/top200-universities-2011";
import type { WritingTask1Guide } from "./types";

/** Demo task with guided writing (V1). Open Cam 19 Test 2 → Task 1 tab. */
export const WRITING_TASK1_GUIDE_DEMO = {
  setId: "cambridge-19",
  testId: "test-2",
} as const;

const GUIDE_BY_KEY: Record<string, WritingTask1Guide> = {
  [`${WRITING_TASK1_GUIDE_DEMO.setId}|${WRITING_TASK1_GUIDE_DEMO.testId}`]:
    top200Universities2011Guide,
};

export function getWritingTask1Guide(
  setId: string,
  testId: string,
): WritingTask1Guide | null {
  return GUIDE_BY_KEY[`${setId}|${testId}`] ?? null;
}

export function hasWritingTask1Guide(setId: string, testId: string): boolean {
  return getWritingTask1Guide(setId, testId) != null;
}

export {
  emptyGuideProgress,
  mergeGuideSentencesToHtml,
  mergeGuideSentencesToPlainText,
  parseGuideProgress,
  GUIDE_CHECKLIST_ORDER,
  guidePreWriteStepsDone,
  guideSectionSentenceRange,
  isGuideChecklistComplete,
  isGuideChecklistUnlocked,
  isGuideSectionComplete,
  activeGuideChecklistId,
} from "./types";

export type {
  GuideChecklistId,
  WritingTask1Guide,
  WritingTask1GuideProgress,
  WritingTask1GuideSection,
  WritingTask1GuideSentence,
  WritingTask1PreWriteStep,
} from "./types";

export { pickGuideCopy, type GuideLocaleCopy } from "./locale-copy";
