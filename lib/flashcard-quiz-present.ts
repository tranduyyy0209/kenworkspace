import type {
  AiCardQuiz,
  AiContextQuestion,
  AiGapQuestion,
  AiPassageClozeQuestion,
  AiSentencePickQuestion,
  DrillStepKind,
} from "@/lib/flashcard-quiz-ai";
import { shufflePassageBlanks } from "@/lib/flashcard-quiz-passage";
import { enrichQuizOptionExplanations } from "@/lib/flashcard-quiz-explanations";
import { gapUsesTypingInput, prepareGapForPractice } from "@/lib/flashcard-gap-typing";
import type { Flashcard } from "@/lib/flashcard-storage";
import {
  narrowQuizToPracticeStep,
  pickWeightedPracticeStep,
} from "@/lib/flashcard-quiz-practice";

const MC_IDS = ["a", "b", "c", "d"] as const;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

type McBlock = {
  options: { id: string; label: string }[];
  correctId: string;
};

function labelInAvoidSet(label: string, avoid?: Set<string> | null): boolean {
  if (!avoid || avoid.size === 0) return false;
  const key = label.trim().toLowerCase();
  for (const a of avoid) {
    if (a.trim().toLowerCase() === key) return true;
  }
  return false;
}

function shuffleMcBlock<T extends McBlock>(
  block: T,
  opts?: { avoidCorrectLabels?: Set<string> | null },
): T {
  const correctLabel = block.options
    .find((o) => o.id === block.correctId)
    ?.label.trim();
  if (!correctLabel) return block;

  let shuffled = shuffle(block.options);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const options = shuffled.map((o, i) => ({
      ...o,
      id: MC_IDS[i] ?? o.id,
    }));
    const correctId =
      options.find((o) => o.label.trim() === correctLabel)?.id ??
      options[0]!.id;
    if (
      !labelInAvoidSet(correctLabel, opts?.avoidCorrectLabels) ||
      attempt === 11
    ) {
      return { ...block, options, correctId };
    }
    shuffled = shuffle(block.options);
  }
  const options = shuffled.map((o, i) => ({
    ...o,
    id: MC_IDS[i] ?? o.id,
  }));
  const correctId =
    options.find((o) => o.label.trim() === correctLabel)?.id ?? options[0]!.id;
  return { ...block, options, correctId };
}

export function shuffleQuizMcOptions(
  quiz: AiCardQuiz,
  opts?: { avoidCorrectLabels?: Set<string> | null },
): AiCardQuiz {
  return {
    context: quiz.context
      ? (shuffleMcBlock(quiz.context, opts) as AiContextQuestion)
      : null,
    sentence: quiz.sentence
      ? (shuffleMcBlock(quiz.sentence, opts) as AiSentencePickQuestion)
      : null,
    gap:
      quiz.gap && quiz.gap.options.length > 0
        ? (shuffleMcBlock(quiz.gap, opts) as AiGapQuestion)
        : quiz.gap,
    order: quiz.order,
    passage: quiz.passage ? shufflePassageBlanks(quiz.passage) : null,
  };
}

export function quizStepKinds(quiz: AiCardQuiz): DrillStepKind[] {
  const steps: DrillStepKind[] = [];
  if (quiz.context) steps.push("context");
  if (quiz.sentence) steps.push("sentence");
  if (quiz.gap) steps.push("gap");
  // "order" (put the words in order) is turned off: too slow to do.
  if (quiz.passage) steps.push("passage");
  return steps;
}

/** MC steps shown immediately while AI quiz loads in the background. */
const INSTANT_MC_STEPS: DrillStepKind[] = ["context", "sentence", "gap"];

export function pickInstantMcPracticeStep(
  steps: DrillStepKind[],
): DrillStepKind | null {
  for (const kind of INSTANT_MC_STEPS) {
    if (steps.includes(kind)) return kind;
  }
  return null;
}

/** One instant MC exercise per word — no order/passage until AI is ready. */
export function prepareInstantPracticeRound(
  quiz: AiCardQuiz,
  opts?: { avoidCorrectLabels?: Set<string> | null },
  card?: Flashcard,
  pool: Flashcard[] = [],
): AiCardQuiz {
  const steps = quizStepKinds(quiz);
  const pick =
    pickInstantMcPracticeStep(steps) ?? pickWeightedPracticeStep(steps);
  let narrowed = narrowQuizToPracticeStep(quiz, pick);
  if (quizStepKinds(narrowed).length === 0) {
    for (const kind of steps) {
      narrowed = narrowQuizToPracticeStep(quiz, kind);
      if (quizStepKinds(narrowed).length > 0) break;
    }
  }
  let prepared = shuffleQuizMcOptions(narrowed, opts);
  if (card && prepared.gap) {
    const gap = prepareGapForPractice(prepared.gap, card);
    prepared = { ...prepared, gap };
    if (gap && !gapUsesTypingInput(gap)) {
      const enriched = enrichQuizOptionExplanations(
        {
          context: null,
          sentence: null,
          gap,
          order: null,
          passage: null,
        },
        card,
        pool,
      );
      prepared = { ...prepared, gap: enriched.gap };
    }
  }
  return prepared;
}

/** One random exercise per word → 10 words ≈ 10 questions in a session. */
export function narrowQuizToOneRandomStep(quiz: AiCardQuiz): AiCardQuiz {
  const steps = quizStepKinds(quiz);
  if (steps.length === 0) return quiz;
  if (steps.length === 1) {
    const only = steps[0]!;
    const narrowed = narrowQuizToPracticeStep(quiz, only);
    return quizStepKinds(narrowed).length > 0 ? narrowed : quiz;
  }

  const pick = pickWeightedPracticeStep(steps);
  let narrowed = narrowQuizToPracticeStep(quiz, pick);
  if (quizStepKinds(narrowed).length > 0) {
    return narrowed;
  }

  for (const kind of steps) {
    narrowed = narrowQuizToPracticeStep(quiz, kind);
    if (quizStepKinds(narrowed).length > 0) return narrowed;
  }
  return quiz;
}

/** Step shown in UI must exist on the prepared quiz (avoids blank gap shell). */
export function resolveActiveDrillStep(
  step: DrillStepKind,
  quiz: AiCardQuiz | undefined,
): DrillStepKind {
  const steps = quiz ? quizStepKinds(quiz) : [];
  if (steps.length === 0) return step;
  if (steps.includes(step)) return step;
  return steps[0]!;
}

export function prepareQuizForPracticeRound(
  quiz: AiCardQuiz,
  opts?: { avoidCorrectLabels?: Set<string> | null },
  card?: Flashcard,
  pool: Flashcard[] = [],
): AiCardQuiz {
  let prepared = shuffleQuizMcOptions(narrowQuizToOneRandomStep(quiz), opts);
  if (card && prepared.gap) {
    const gap = prepareGapForPractice(prepared.gap, card);
    prepared = { ...prepared, gap };
    if (gap && !gapUsesTypingInput(gap)) {
      const enriched = enrichQuizOptionExplanations(
        {
          context: null,
          sentence: null,
          gap,
          order: null,
          passage: null,
        },
        card,
        pool,
      );
      prepared = { ...prepared, gap: enriched.gap };
    }
  }
  return prepared;
}

export function correctOptionLabel(
  block: McBlock | null | undefined,
): string | null {
  if (!block) return null;
  return (
    block.options.find((o) => o.id === block.correctId)?.label.trim() ?? null
  );
}

export function shufflePassageQuestion(
  passage: AiPassageClozeQuestion,
): AiPassageClozeQuestion {
  return shufflePassageBlanks(passage);
}
