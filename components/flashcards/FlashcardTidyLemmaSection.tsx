"use client";

import { Loader2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { LemmaTidyBulkProgress } from "@/lib/flashcard-lemma-tidy-bulk";
import type { LemmaTidySuggestion } from "@/lib/flashcard-lemma-tidy";

type Props = {
  suggestions: LemmaTidySuggestion[];
  appliedIds: Set<string>;
  applying: boolean;
  loading: boolean;
  progress: LemmaTidyBulkProgress | null;
  onApplyAll: () => void;
};

export function FlashcardTidyLemmaSection({
  suggestions,
  appliedIds,
  applying,
  loading,
  progress,
  onApplyAll,
}: Props) {
  const { t } = useI18n();
  const pending = suggestions.filter((s) => !appliedIds.has(s.cardId));
  const working =
    !!progress && progress.total > 0 && progress.done < progress.total;

  if (loading) {
    return (
      <section>
        <div className="flex items-center gap-2 text-sm text-zinc-500">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          {t("flashcardTidyLemmaLoading")}
        </div>
      </section>
    );
  }

  if (!suggestions.length && !loading) {
    return (
      <p className="text-sm text-emerald-700 dark:text-emerald-400">
        {t("flashcardTidyLemmaNone")}
      </p>
    );
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {t("flashcardTidyLemmaHeading")} ({pending.length}{" "}
          {t("flashcardTidyFillLeft")})
        </h3>
        {pending.length > 0 ? (
          <button
            type="button"
            disabled={applying || working}
            onClick={() => void onApplyAll()}
            className="text-xs font-medium text-sky-700 underline-offset-2 hover:underline disabled:opacity-50 dark:text-sky-300"
          >
            {working ? t("flashcardTidyLemmaApplying") : t("flashcardTidyLemmaAll")}
          </button>
        ) : (
          <span className="text-xs text-emerald-600">{t("flashcardTidyLemmaDone")}</span>
        )}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("flashcardTidyLemmaHint")}
      </p>
      {working && progress ? (
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span className="min-w-0 truncate">
              {progress.currentWord
                ? t("flashcardTidyLemmaProgress").replace(
                    "{word}",
                    progress.currentWord,
                  )
                : t("flashcardTidyLemmaApplying")}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            <div
              className="h-full rounded-full bg-sky-500 transition-all"
              style={{
                width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
      ) : null}
      <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
        {suggestions.map((s) => (
          <li
            key={s.cardId}
            className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700"
          >
            <p className="font-medium text-zinc-900 dark:text-zinc-100">
              <span className="text-zinc-500 line-through">{s.currentWord}</span>
              <span className="mx-1.5 text-zinc-400">→</span>
              {s.lemma}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">{s.reason}</p>
            {appliedIds.has(s.cardId) ? (
              <span className="text-xs text-emerald-600">{t("flashcardTidyDone")}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
