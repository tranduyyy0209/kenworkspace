import type { Flashcard } from "@/lib/flashcard-storage";
import type { AiCardQuiz, AiGapQuestion } from "@/lib/flashcard-quiz-ai";
import { buildGapMcQuestion, buildGapQuestion } from "@/lib/flashcard-quiz";

/** Ensure gap step has multiple-choice options (from AI or rule-based fallback). */
export function ensureGapMcOptions(
  card: Flashcard,
  pool: Flashcard[],
  quiz: AiCardQuiz,
): AiCardQuiz {
  if (!quiz.gap) return quiz;

  const gap = quiz.gap;
  if ((gap.options?.length ?? 0) >= 3 && gap.correctId) {
    const typedPrompt =
      /type the missing/i.test(gap.prompt) || /type the missing phrase/i.test(gap.prompt);
    return {
      ...quiz,
      gap: {
        ...gap,
        prompt: typedPrompt ? "Which phrase fits the blank?" : gap.prompt,
      },
    };
  }

  const mc = buildGapMcQuestion(card, pool);
  const base = buildGapQuestion(card);
  if (!mc) return quiz;

  const correctLabel =
    mc.options.find((o) => o.id === mc.correctId)?.label ?? gap.answer ?? base?.answer ?? "";

  const nextGap: AiGapQuestion = {
    type: "gap",
    prompt: "Which phrase fits the blank?",
    before: gap.before || base?.before || "",
    after: gap.after || base?.after || "",
    answer: gap.answer?.trim() || correctLabel,
    options: mc.options.map((o) => ({ id: o.id, label: o.label })),
    correctId: mc.correctId,
  };

  return { ...quiz, gap: nextGap };
}

export function gapHasMcOptions(
  gap: Pick<AiGapQuestion, "options"> | null | undefined,
): boolean {
  return (gap?.options?.length ?? 0) >= 3;
}
