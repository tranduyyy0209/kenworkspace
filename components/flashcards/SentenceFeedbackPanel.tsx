"use client";

import { Check } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { SentenceCheckResult } from "@/lib/flashcard-sentence-feedback";

type Props = {
  fb: SentenceCheckResult;
  userSentence: string;
  onApplySuggestion?: () => void;
};

export function SentenceFeedbackPanel({
  fb,
  userSentence,
  onApplySuggestion,
}: Props) {
  const { t } = useI18n();
  const styles =
    fb.status === "good"
      ? "border-emerald-200/70 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800/50 dark:bg-emerald-950/25 dark:text-emerald-100"
      : fb.status === "minor"
        ? "border-amber-200/70 bg-amber-50/60 text-amber-950 dark:border-amber-800/50 dark:bg-amber-950/20 dark:text-amber-100"
        : "border-red-200/70 bg-red-50/50 text-red-950 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-100";

  const label =
    fb.status === "good"
      ? t("flashcardFeedbackGood")
      : fb.status === "minor"
        ? t("flashcardFeedbackMinor")
        : t("flashcardFeedbackWrong");

  const showSuggestion =
    fb.corrected.trim().length > 0 &&
    fb.corrected.trim() !== userSentence &&
    fb.status !== "good";

  const detailItems: Array<{ key: string; label: string; body: string }> = [];
  if (fb.spelling.trim()) {
    detailItems.push({
      key: "spelling",
      label: t("flashcardSpellingNotes"),
      body: fb.spelling,
    });
  }
  if (fb.grammar.trim()) {
    detailItems.push({
      key: "grammar",
      label: t("flashcardGrammarNotes"),
      body: fb.grammar,
    });
  }
  if (fb.tip.trim()) {
    detailItems.push({
      key: "tip",
      label: t("flashcardSentenceTip"),
      body: fb.tip,
    });
  }

  return (
    <div className={`mt-3 w-full rounded-lg border px-3 py-2 ${styles}`}>
      <div className="flex items-center gap-1.5">
        {fb.status === "good" && (
          <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />
        )}
        <span className="text-[10px] font-bold uppercase tracking-wide opacity-80">
          {label}
        </span>
      </div>
      <p className="mt-1 text-sm leading-snug">{fb.headline}</p>
      {(detailItems.length > 0 || showSuggestion) && (
        <div className="mt-2 space-y-1.5 rounded-md border border-current/20 bg-white/55 px-2.5 py-2 dark:bg-black/15">
          {detailItems.map((item) => (
            <p
              key={item.key}
              className="text-xs leading-relaxed text-current/90"
            >
              <span className="font-semibold">{item.label}: </span>
              {item.body}
            </p>
          ))}
          {showSuggestion && onApplySuggestion ? (
            <button
              type="button"
              onClick={onApplySuggestion}
              className="w-full rounded-md border border-current/15 bg-white/70 px-2 py-1.5 text-left text-xs leading-relaxed transition hover:bg-white dark:bg-zinc-900/40 dark:hover:bg-zinc-900/60"
            >
              <span className="font-medium">{t("flashcardBetterSentence")}</span>
              <span className="mt-0.5 block whitespace-pre-wrap text-current/90">
                {fb.corrected}
              </span>
            </button>
          ) : showSuggestion ? (
            <p className="text-xs leading-relaxed text-current/90">
              <span className="font-medium">{t("flashcardBetterSentence")}: </span>
              {fb.corrected}
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
