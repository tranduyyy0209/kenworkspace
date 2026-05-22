"use client";

import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";

type Props = {
  gloss?: string;
  summary: string;
  detail?: string;
  microTip?: string;
  reasonType?: QuizFeedbackReason;
  tone: "correct" | "wrong-pick" | "muted";
};

const REASON_LABEL: Record<QuizFeedbackReason, string> = {
  grammar: "Grammar",
  collocation: "Collocation",
  unnatural: "Unnatural",
  category: "Meaning",
};

/** Feedback under a revealed MC option — specific reason + optional pattern tip. */
export function QuizOptionFeedback({
  summary,
  detail,
  microTip,
  reasonType,
  tone,
}: Props) {
  const text = summary.trim();
  if (!text) return null;

  const textClass =
    tone === "correct"
      ? "text-emerald-800 dark:text-emerald-300"
      : tone === "wrong-pick"
        ? "text-red-800 dark:text-red-300"
        : "text-zinc-600 dark:text-zinc-400";

  const reasonLabel =
    tone === "wrong-pick" && reasonType ? REASON_LABEL[reasonType] : null;

  return (
    <div className={`mt-2.5 space-y-1 border-t border-zinc-100/90 pt-2 dark:border-zinc-700/80`}>
      {reasonLabel ? (
        <span className="text-[10px] font-semibold uppercase tracking-wide text-red-700/80 dark:text-red-300/80">
          {reasonLabel}
        </span>
      ) : null}
      <p className={`text-xs font-medium leading-relaxed ${textClass}`}>{text}</p>
      {detail?.trim() ? (
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {detail.trim()}
        </p>
      ) : null}
      {microTip?.trim() ? (
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          <span className="font-semibold text-zinc-600 dark:text-zinc-300">
            Tip:{" "}
          </span>
          {microTip.trim()}
        </p>
      ) : null}
    </div>
  );
}
