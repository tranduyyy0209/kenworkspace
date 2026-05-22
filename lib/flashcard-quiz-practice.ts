import type { AiCardQuiz, AiGapQuestion, DrillStepKind } from "@/lib/flashcard-quiz-ai";

/** Practice uses typed gap only (no four-button MC). */
export function stripGapMcOptions(gap: AiGapQuestion): AiGapQuestion {
  const typedPrompt =
    gap.prompt && !/which phrase fits/i.test(gap.prompt)
      ? gap.prompt
      : "Type the missing phrase:";
  return {
    ...gap,
    prompt: typedPrompt,
    options: [],
    correctId: "",
  };
}

export function quizHasAnyStep(quiz: AiCardQuiz): boolean {
  return Boolean(
    quiz.context ||
      quiz.sentence ||
      quiz.gap ||
      quiz.order ||
      quiz.passage,
  );
}

const PRACTICE_STEP_WEIGHTS: Partial<Record<DrillStepKind, number>> = {
  passage: 34,
  order: 28,
  gap: 22,
  sentence: 9,
  context: 7,
};

export function pickWeightedPracticeStep(steps: DrillStepKind[]): DrillStepKind {
  if (steps.length === 0) return "gap";
  if (steps.length === 1) return steps[0]!;

  let total = 0;
  const weighted: { kind: DrillStepKind; w: number }[] = [];
  for (const kind of steps) {
    const w = PRACTICE_STEP_WEIGHTS[kind] ?? 12;
    total += w;
    weighted.push({ kind, w });
  }
  let r = Math.random() * total;
  for (const { kind, w } of weighted) {
    r -= w;
    if (r <= 0) return kind;
  }
  return steps[steps.length - 1]!;
}

export function narrowQuizToPracticeStep(
  quiz: AiCardQuiz,
  pick: DrillStepKind,
): AiCardQuiz {
  return {
    context: pick === "context" ? quiz.context : null,
    sentence: pick === "sentence" ? quiz.sentence : null,
    gap: pick === "gap" ? quiz.gap : null,
    order: pick === "order" ? quiz.order : null,
    passage: pick === "passage" ? quiz.passage : null,
  };
}

/** Steps that already surface the target in the prompt (highlight, options, bank). */
export function drillStepShowsHeadword(step: DrillStepKind): boolean {
  return step === "sentence" || step === "order";
}
