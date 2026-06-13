import type { Task2EssayType } from "./essay-type";

export type Task2GuideStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type Task2EssayPlan = {
  introduction: string[];
  body1: string[];
  body2: string[];
  conclusion: string[];
};

export type WritingTask2GuideProgress = {
  step: Task2GuideStep;
  /** Highest step fully completed (0–7). Unlocks step maxCompleted + 1. */
  maxStepCompleted: number;
  essayType: Task2EssayType | "";
  analysisQuizAnswer: string;
  analysisQuizCorrect: boolean;
  body1Idea: string;
  body2Idea: string;
  essayPlan: Task2EssayPlan;
  introductionText: string;
  body1Text: string;
  body2Text: string;
  conclusionText: string;
};

export type Task2GuideStepId =
  | "analysis"
  | "ideas"
  | "plan"
  | "introduction"
  | "body1"
  | "body2"
  | "conclusion";

export const TASK2_GUIDE_STEPS: Task2GuideStepId[] = [
  "analysis",
  "ideas",
  "plan",
  "introduction",
  "body1",
  "body2",
  "conclusion",
];

export function stepIdToNumber(id: Task2GuideStepId): Task2GuideStep {
  return (TASK2_GUIDE_STEPS.indexOf(id) + 1) as Task2GuideStep;
}

export function stepNumberToId(step: number): Task2GuideStepId {
  return TASK2_GUIDE_STEPS[Math.min(6, Math.max(0, step - 1))] ?? "analysis";
}

export function emptyEssayPlan(): Task2EssayPlan {
  return {
    introduction: ["Paraphrase the question", "Thesis / your main answer"],
    body1: ["Main idea", "Reason", "Example"],
    body2: ["Main idea", "Reason", "Example"],
    conclusion: ["Restate your opinion / summary"],
  };
}

export function emptyTask2GuideProgress(): WritingTask2GuideProgress {
  return {
    step: 1,
    maxStepCompleted: 0,
    essayType: "",
    analysisQuizAnswer: "",
    analysisQuizCorrect: false,
    body1Idea: "",
    body2Idea: "",
    essayPlan: emptyEssayPlan(),
    introductionText: "",
    body1Text: "",
    body2Text: "",
    conclusionText: "",
  };
}

export function parseTask2GuideProgress(raw: unknown): WritingTask2GuideProgress {
  const base = emptyTask2GuideProgress();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const o = raw as Record<string, unknown>;

  const parsePlanLines = (key: keyof Task2EssayPlan): string[] => {
    const arr = o.essayPlan && typeof o.essayPlan === "object"
      ? (o.essayPlan as Record<string, unknown>)[key]
      : null;
    if (!Array.isArray(arr)) return base.essayPlan[key];
    return arr.map((s) => (typeof s === "string" ? s : ""));
  };

  const step =
    typeof o.step === "number"
      ? (Math.min(7, Math.max(1, Math.floor(o.step))) as Task2GuideStep)
      : 1;
  const maxStepCompleted =
    typeof o.maxStepCompleted === "number"
      ? Math.min(7, Math.max(0, Math.floor(o.maxStepCompleted)))
      : 0;

  const essayTypeRaw = o.essayType;
  const essayType =
    essayTypeRaw === "opinion" ||
    essayTypeRaw === "discussion" ||
    essayTypeRaw === "advantages_disadvantages" ||
    essayTypeRaw === "problem_solution" ||
    essayTypeRaw === "two_part"
      ? essayTypeRaw
      : "";

  return {
    step,
    maxStepCompleted,
    essayType,
    analysisQuizAnswer:
      typeof o.analysisQuizAnswer === "string" ? o.analysisQuizAnswer : "",
    analysisQuizCorrect: Boolean(o.analysisQuizCorrect),
    body1Idea: typeof o.body1Idea === "string" ? o.body1Idea : "",
    body2Idea: typeof o.body2Idea === "string" ? o.body2Idea : "",
    essayPlan: {
      introduction: parsePlanLines("introduction"),
      body1: parsePlanLines("body1"),
      body2: parsePlanLines("body2"),
      conclusion: parsePlanLines("conclusion"),
    },
    introductionText:
      typeof o.introductionText === "string" ? o.introductionText : "",
    body1Text: typeof o.body1Text === "string" ? o.body1Text : "",
    body2Text: typeof o.body2Text === "string" ? o.body2Text : "",
    conclusionText:
      typeof o.conclusionText === "string" ? o.conclusionText : "",
  };
}

export function isTask2StepUnlocked(
  stepNum: Task2GuideStep,
  progress: WritingTask2GuideProgress,
): boolean {
  return stepNum <= progress.maxStepCompleted + 1;
}

export function isTask2StepComplete(
  stepNum: Task2GuideStep,
  progress: WritingTask2GuideProgress,
): boolean {
  return progress.maxStepCompleted >= stepNum;
}

export function canCompleteTask2Step(
  stepNum: Task2GuideStep,
  progress: WritingTask2GuideProgress,
): boolean {
  switch (stepNum) {
    case 1:
      return progress.analysisQuizCorrect && Boolean(progress.essayType);
    case 2:
      return (
        progress.body1Idea.trim().length >= 8 &&
        progress.body2Idea.trim().length >= 8
      );
    case 3:
      return progress.essayPlan.introduction.some((l) => l.trim()) &&
        progress.essayPlan.body1.some((l) => l.trim());
    case 4:
      return progress.introductionText.trim().split(/\s+/).length >= 25;
    case 5:
      return progress.body1Text.trim().split(/\s+/).filter(Boolean).length >= 50;
    case 6:
      return progress.body2Text.trim().split(/\s+/).filter(Boolean).length >= 50;
    case 7:
      return progress.conclusionText.trim().split(/\s+/).filter(Boolean).length >= 25;
    default:
      return false;
  }
}

export function completeTask2Step(
  progress: WritingTask2GuideProgress,
  stepNum: Task2GuideStep,
): WritingTask2GuideProgress {
  const nextCompleted = Math.max(progress.maxStepCompleted, stepNum);
  const nextStep = Math.min(7, stepNum + 1) as Task2GuideStep;
  return {
    ...progress,
    maxStepCompleted: nextCompleted,
    step: stepNum >= 7 ? 7 : nextStep,
  };
}

export function buildEssayPlanFromIdeas(
  body1Idea: string,
  body2Idea: string,
  essayType: Task2EssayType,
): Task2EssayPlan {
  const thesis =
    essayType === "discussion"
      ? "State that both views will be discussed + your opinion"
      : essayType === "problem_solution"
        ? "Introduce the problem and that solutions will be suggested"
        : essayType === "advantages_disadvantages"
          ? "Introduce the topic + whether advantages or disadvantages are stronger"
          : "Clear thesis answering the question";

  return {
    introduction: ["Paraphrase the question", thesis],
    body1: [body1Idea.trim() || "Main idea for body 1", "Reason", "Example"],
    body2: [body2Idea.trim() || "Main idea for body 2", "Reason", "Example"],
    conclusion: ["In conclusion, restate your main answer (no new ideas)"],
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function mergeTask2GuideToPlainText(
  progress: WritingTask2GuideProgress,
): string {
  const parts = [
    progress.introductionText.trim(),
    progress.body1Text.trim(),
    progress.body2Text.trim(),
    progress.conclusionText.trim(),
  ].filter(Boolean);
  return parts.join("\n\n");
}

export function mergeTask2GuideToHtml(
  progress: WritingTask2GuideProgress,
): string {
  const plain = mergeTask2GuideToPlainText(progress);
  if (!plain) return "";
  return plain
    .split(/\n\n+/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
