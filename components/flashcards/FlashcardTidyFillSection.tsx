"use client";

import { Loader2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { CurateBulkProgress } from "@/lib/flashcard-curate-bulk";

type Props = {
  neededCount: number;
  applying: boolean;
  fillProgress: CurateBulkProgress | null;
  filledDone: number;
  onFillAll: () => void;
};

export function FlashcardTidyFillSection({
  neededCount,
  applying,
  fillProgress,
  filledDone,
  onFillAll,
}: Props) {
  const { t } = useI18n();
  const filling = !!fillProgress && fillProgress.total > 0 && fillProgress.done < fillProgress.total;
  const pending = Math.max(0, neededCount - filledDone);

  if (neededCount <= 0 && filledDone <= 0) {
    return (
      <p className="text-sm text-emerald-700 dark:text-emerald-400">
        {t("flashcardTidyFillAllComplete")}
      </p>
    );
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {t("flashcardTidyFillHeading")} ({pending > 0 ? pending : 0}{" "}
          {t("flashcardTidyFillLeft")})
        </h3>
        {pending > 0 ? (
          <button
            type="button"
            disabled={applying || filling}
            onClick={() => void onFillAll()}
            className="text-xs font-medium text-sky-700 underline-offset-2 hover:underline disabled:opacity-50 dark:text-sky-300"
          >
            {filling ? t("flashcardTidyFilling") : t("flashcardTidyFillAll")}
          </button>
        ) : filledDone > 0 ? (
          <span className="text-xs text-emerald-600">{t("flashcardTidyFillDone")}</span>
        ) : null}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("flashcardTidyFillHint")}
      </p>
      {filling && fillProgress ? (
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span className="min-w-0 truncate">
              {fillProgress.currentWord
                ? t("flashcardTidyFillProgress").replace(
                    "{word}",
                    fillProgress.currentWord,
                  )
                : t("flashcardTidyFilling")}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
            <div
              className="h-full rounded-full bg-sky-500 transition-all"
              style={{
                width: `${fillProgress.total ? Math.round((fillProgress.done / fillProgress.total) * 100) : 0}%`,
              }}
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
