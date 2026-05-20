"use client";

import { useState } from "react";
import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";
import type { TranslationKey } from "@/lib/i18n";

type Props = {
  gloss?: string;
  summary: string;
  detail?: string;
  reasonType?: QuizFeedbackReason;
  tone: "correct" | "wrong-pick" | "muted";
  t: (key: TranslationKey) => string;
};

export function QuizOptionFeedback({
  gloss,
  summary,
  detail,
  reasonType,
  tone,
  t,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasMore = Boolean(detail?.trim());
  const textClass =
    tone === "correct"
      ? "text-emerald-800 dark:text-emerald-300"
      : tone === "wrong-pick"
        ? "text-red-800 dark:text-red-300"
        : "text-zinc-600 dark:text-zinc-400";

  return (
    <span className={`mt-2 block space-y-1 text-xs leading-relaxed ${textClass}`}>
      {gloss ? (
        <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
          {gloss}
        </span>
      ) : null}
      <span className="block font-medium">{summary}</span>
      {hasMore ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="text-[11px] font-medium text-zinc-500 underline decoration-zinc-400 underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200"
        >
          {expanded ? t("flashcardFeedbackHide") : t("flashcardFeedbackWhy")}
        </button>
      ) : null}
      {hasMore && expanded ? (
        <span className="block text-[11px] leading-relaxed opacity-90">
          {detail}
        </span>
      ) : null}
      {reasonType && !summary.startsWith("❌") && !summary.startsWith("✅") ? (
        <span className="sr-only">{reasonType}</span>
      ) : null}
    </span>
  );
}
