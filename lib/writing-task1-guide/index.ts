import { top200Universities2011Guide } from "./guides/top200-universities-2011";
import { buildGenericTask1Guide } from "./generic-guide";
import type { WritingTask1Guide } from "./types";

/** Demo task with task-specific guided writing. Open Cam 19 Test 2 → Task 1 tab. */
export const WRITING_TASK1_GUIDE_DEMO = {
  setId: "cambridge-19",
  testId: "test-2",
} as const;

const GUIDE_BY_KEY: Record<string, WritingTask1Guide> = {
  [`${WRITING_TASK1_GUIDE_DEMO.setId}|${WRITING_TASK1_GUIDE_DEMO.testId}`]:
    top200Universities2011Guide,
};

export type GetWritingTask1GuideOptions = {
  /** When set, returns a universal 9-sentence guide if no task-specific guide exists. */
  prompt?: string;
};

export function getWritingTask1Guide(
  setId: string,
  testId: string,
  options?: GetWritingTask1GuideOptions,
): WritingTask1Guide | null {
  const specific = GUIDE_BY_KEY[`${setId}|${testId}`];
  if (specific) return specific;
  const prompt = options?.prompt?.trim();
  if (prompt) return buildGenericTask1Guide(prompt);
  return null;
}

export function hasWritingTask1Guide(
  setId: string,
  testId: string,
  prompt?: string,
): boolean {
  return getWritingTask1Guide(setId, testId, { prompt }) != null;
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
  WritingTask1GuideChartType,
  WritingTask1GuideProgress,
  WritingTask1GuideSection,
  WritingTask1GuideSentence,
  WritingTask1PreWriteStep,
} from "./types";

export { pickGuideCopy, type GuideLocaleCopy } from "./locale-copy";
export { buildGenericTask1Guide } from "./generic-guide";
