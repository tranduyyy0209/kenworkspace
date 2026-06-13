"use client";

import { Loader2 } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { CurateBulkProgress } from "@/lib/flashcard-curate-bulk";
import type { LemmaTidyBulkProgress } from "@/lib/flashcard-lemma-tidy-bulk";
import type { LemmaTidySuggestion } from "@/lib/flashcard-lemma-tidy";

type MovePreview = {
  id: string;
  word: string;
  detail: string;
  done: boolean;
};

type Props = {
  pendingMoves: number;
  pendingLemma: number;
  pendingFill: number;
  pendingRenames?: number;
  movePreviews?: MovePreview[];
  lemmaPreviews?: LemmaTidySuggestion[];
  appliedLemmaIds: Set<string>;
  applying: boolean;
  lemmaLoading: boolean;
  lemmaProgress: LemmaTidyBulkProgress | null;
  fillProgress: CurateBulkProgress | null;
  onApplyAll: () => void;
};

export function FlashcardTidyApplyPanel({
  pendingMoves,
  pendingLemma,
  pendingFill,
  pendingRenames = 0,
  movePreviews = [],
  lemmaPreviews = [],
  appliedLemmaIds,
  applying,
  lemmaLoading,
  lemmaProgress,
  fillProgress,
  onApplyAll,
}: Props) {
  const { t } = useI18n();
  const totalPending = pendingMoves + pendingLemma + pendingFill + pendingRenames;
  const lemmaWorking =
    !!lemmaProgress && lemmaProgress.total > 0 && lemmaProgress.done < lemmaProgress.total;
  const fillWorking =
    !!fillProgress && fillProgress.total > 0 && fillProgress.done < fillProgress.total;
  const working = applying || lemmaWorking || fillWorking || lemmaLoading;

  const progressLabel =
    (lemmaWorking && lemmaProgress?.currentWord
      ? t("flashcardTidyLemmaProgress").replace("{word}", lemmaProgress.currentWord)
      : null) ??
    (fillWorking && fillProgress?.currentWord
      ? t("flashcardTidyFillProgress").replace("{word}", fillProgress.currentWord)
      : null) ??
    (lemmaLoading ? t("flashcardTidyLemmaLoading") : null) ??
    (applying ? t("flashcardTidyApplying") : null);

  const progressDone = lemmaProgress?.done ?? fillProgress?.done ?? 0;
  const progressTotal = lemmaProgress?.total ?? fillProgress?.total ?? 0;
  const progressPct =
    progressTotal > 0 ? Math.round((progressDone / progressTotal) * 100) : 0;

  const previewMoves = movePreviews.filter((m) => !m.done).slice(0, 3);
  const previewLemmas = lemmaPreviews
    .filter((s) => !appliedLemmaIds.has(s.cardId))
    .slice(0, 3);

  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-zinc-200 bg-zinc-50/80 px-3 py-3 text-sm dark:border-zinc-700 dark:bg-zinc-800/40">
        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {t("flashcardTidyUnifiedHeading")}
        </p>
        {totalPending > 0 ? (
          <ul className="mt-2 space-y-1 text-zinc-800 dark:text-zinc-200">
            {pendingRenames > 0 ? (
              <li>
                {t("flashcardTidySummaryRenames").replace(
                  "{n}",
                  String(pendingRenames),
                )}
              </li>
            ) : null}
            {pendingMoves > 0 ? (
              <li>
                {t("flashcardTidySummaryMoves").replace("{n}", String(pendingMoves))}
              </li>
            ) : null}
            {pendingLemma > 0 ? (
              <li>
                {t("flashcardTidySummaryLemma").replace("{n}", String(pendingLemma))}
              </li>
            ) : null}
            {pendingFill > 0 ? (
              <li>
                {t("flashcardTidySummaryFill").replace("{n}", String(pendingFill))}
              </li>
            ) : null}
          </ul>
        ) : (
          <p className="mt-2 text-emerald-700 dark:text-emerald-400">
            {t("flashcardTidySummaryAllDone")}
          </p>
        )}

        {previewMoves.length + previewLemmas.length > 0 && totalPending > 0 ? (
          <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto border-t border-zinc-200/80 pt-2 text-xs text-zinc-500 dark:border-zinc-600/80">
            {previewMoves.map((m) => (
              <li key={m.id} className="truncate">
                {m.word} → {m.detail}
              </li>
            ))}
            {previewLemmas.map((s) => (
              <li key={s.cardId} className="truncate">
                <span className="line-through">{s.currentWord}</span> → {s.lemma}
              </li>
            ))}
            {totalPending > previewMoves.length + previewLemmas.length ? (
              <li className="italic text-zinc-400">
                {t("flashcardTidySummaryMore").replace(
                  "{n}",
                  String(
                    totalPending - previewMoves.length - previewLemmas.length,
                  ),
                )}
              </li>
            ) : null}
          </ul>
        ) : null}
      </div>

      {working && progressLabel ? (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
            <span className="min-w-0 truncate">{progressLabel}</span>
          </div>
          {progressTotal > 0 ? (
            <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-700">
              <div
                className="h-full rounded-full bg-sky-500 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {totalPending > 0 ? (
        <button
          type="button"
          disabled={working}
          onClick={() => void onApplyAll()}
          className="w-full rounded-lg bg-zinc-900 py-3 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
        >
          {working ? t("flashcardTidyApplying") : t("flashcardTidyApplyAll")}
        </button>
      ) : null}
    </div>
  );
}
