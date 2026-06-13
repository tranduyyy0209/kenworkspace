export {
  buildAnalysisQuiz,
  detectTask2EssayType,
  getTask2EssayTypeMeta,
  type Task2EssayType,
  type Task2EssayTypeMeta,
} from "./essay-type";

export {
  TASK2_GUIDE_STEPS,
  buildEssayPlanFromIdeas,
  canCompleteTask2Step,
  completeTask2Step,
  emptyEssayPlan,
  emptyTask2GuideProgress,
  isTask2StepComplete,
  isTask2StepUnlocked,
  mergeTask2GuideToHtml,
  mergeTask2GuideToPlainText,
  parseTask2GuideProgress,
  stepIdToNumber,
  stepNumberToId,
  type Task2EssayPlan,
  type Task2GuideStep,
  type Task2GuideStepId,
  type WritingTask2GuideProgress,
} from "./types";
