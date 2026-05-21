"use client";

import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";

type Props = {
  gloss?: string;
  summary: string;
  detail?: string;
  reasonType?: QuizFeedbackReason;
  tone: "correct" | "wrong-pick" | "muted";
};

/** One-line feedback under a revealed MC option (no duplicate gloss or expand). */
export function QuizOptionFeedback({ summary, tone }: Props) {
  const text = summary.trim();
  if (!text) return null;

  const textClass =
    tone === "correct"
      ? "text-emerald-800 dark:text-emerald-300"
      : tone === "wrong-pick"
        ? "text-red-800 dark:text-red-300"
        : "text-zinc-600 dark:text-zinc-400";

  return (
    <span className={`mt-2 block text-xs font-medium leading-relaxed ${textClass}`}>
      {text}
    </span>
  );
}
