"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardTidyApplyPanel } from "@/components/flashcards/FlashcardTidyApplyPanel";
import {
  applyLemmaTidyBulk,
  type LemmaTidyBulkProgress,
} from "@/lib/flashcard-lemma-tidy-bulk";
import type { LemmaTidySuggestion } from "@/lib/flashcard-lemma-tidy";
import {
  countFlashcardsNeedingCurate,
  curateFlashcardsBulk,
  type CurateBulkProgress,
} from "@/lib/flashcard-curate-bulk";

import {
  createFlashcardSet,
  fetchLemmaTidySuggestions,
  getAllFlashcards,
  getFlashcardSets,
  moveFlashcardToSet,
  tidyFlashcardSet,
  updateFlashcardSet,
  type Flashcard,
  type FlashcardSet,
} from "@/lib/flashcard-storage";
import { type TidySetResult } from "@/lib/flashcard-set-ai";

type Props = {
  set: FlashcardSet;
  cards: Flashcard[];
  onClose: () => void;
  onApplied: () => void;
};

export function FlashcardTidyModal({ set, cards, onClose, onApplied }: Props) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TidySetResult | null>(null);
  const [applying, setApplying] = useState(false);
  const [renameApplied, setRenameApplied] = useState(false);
  const [movedIds, setMovedIds] = useState<Set<string>>(new Set());
  const [curateNeeded, setCurateNeeded] = useState(0);
  const [fillProgress, setFillProgress] = useState<CurateBulkProgress | null>(
    null,
  );
  const [filledCount, setFilledCount] = useState(0);
  const [lemmaSuggestions, setLemmaSuggestions] = useState<LemmaTidySuggestion[]>(
    [],
  );
  const [lemmaLoading, setLemmaLoading] = useState(false);
  const [lemmaAppliedIds, setLemmaAppliedIds] = useState<Set<string>>(new Set());
  const [lemmaProgress, setLemmaProgress] = useState<LemmaTidyBulkProgress | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    const id = window.setTimeout(() => {
      if (!cancelled) {
        setCurateNeeded(countFlashcardsNeedingCurate(cards));
      }
    }, 0);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [cards]);

  const runTidy = async () => {
    setLoading(true);
    setResult(null);
    setRenameApplied(false);
    setMovedIds(new Set());
    setLemmaSuggestions([]);
    setLemmaAppliedIds(new Set());
    setLemmaProgress(null);
    setLemmaLoading(true);
    try {
      const [data, lemmas] = await Promise.all([
        tidyFlashcardSet(set.id),
        fetchLemmaTidySuggestions(set.id).catch(() => [] as LemmaTidySuggestion[]),
      ]);
      setResult(data);
      setLemmaSuggestions(lemmas);
    } catch {
      toast.error("Could not analyze this set");
    } finally {
      setLoading(false);
      setLemmaLoading(false);
    }
  };

  const resolveSetId = async (
    name: string,
    cache: Map<string, string>,
    targetAction?: "existing" | "create",
  ): Promise<string | null> => {
    const key = name.toLowerCase();
    if (cache.has(key)) return cache.get(key)!;
    const loaded = await getFlashcardSets();
    const found = loaded.find((s) => s.name.toLowerCase() === key);
    if (found) {
      cache.set(key, found.id);
      return found.id;
    }
    if (targetAction === "create") {
      const created = await createFlashcardSet(name);
      cache.set(key, created.id);
      cache.set(created.name.toLowerCase(), created.id);
      return created.id;
    }
    return null;
  };

  const applyRename = async (silent = false) => {
    if (!result?.suggestedSetName || renameApplied) return;
    await updateFlashcardSet(set.id, result.suggestedSetName);
    setRenameApplied(true);
    if (!silent) toast.success(t("flashcardTidyRenamesDone"));
  };

  const applyAllMoves = async (silent = false) => {
    if (!result?.outliers.length) return;
    const cache = new Map<string, string>();
    for (const o of result.outliers) {
      if (movedIds.has(o.cardId)) continue;
      const targetId = await resolveSetId(o.suggestedSetName, cache, o.targetAction);
      if (!targetId) continue;
      await moveFlashcardToSet(o.cardId, targetId);
      setMovedIds((prev) => new Set(prev).add(o.cardId));
    }
    if (!silent) toast.success(t("flashcardTidyMovesDone"));
  };

  const applyFillAll = async (silent = false) => {
    const needed = countFlashcardsNeedingCurate(cards);
    if (needed <= 0) {
      setCurateNeeded(0);
      if (!silent) toast.info(t("flashcardTidyFillAllComplete"));
      return;
    }
    setCurateNeeded(needed);
    const bulk = await curateFlashcardsBulk(cards, {
      onProgress: setFillProgress,
    });
    setFilledCount((n) => n + bulk.updated);
    setCurateNeeded(Math.max(0, needed - bulk.updated));
    setFillProgress(null);
    if (!silent) {
      if (bulk.updated > 0) {
        toast.success(
          t("flashcardTidyFillResult").replace("{n}", String(bulk.updated)),
        );
      } else {
        toast.info(t("flashcardTidyFillAllComplete"));
      }
    }
  };

  const applyLemmaAll = async (silent = false) => {
    const pending = lemmaSuggestions.filter((s) => !lemmaAppliedIds.has(s.cardId));
    if (!pending.length) return;
    const all = await getAllFlashcards();
    const bulk = await applyLemmaTidyBulk(all, pending, {
      onProgress: setLemmaProgress,
    });
    setLemmaAppliedIds((prev) => {
      const next = new Set(prev);
      for (const row of pending) next.add(row.cardId);
      return next;
    });
    setLemmaProgress(null);
    if (!silent && bulk.updated > 0) {
      toast.success(
        t("flashcardTidyLemmaResult").replace("{n}", String(bulk.updated)),
      );
    }
  };

  const applyEverything = async () => {
    setApplying(true);
    try {
      await applyRename(true);
      await applyAllMoves(true);
      await applyLemmaAll(true);
      await applyFillAll(true);
      toast.success(t("flashcardTidyApplyAllDone"));
      onApplied();
    } catch {
      toast.error(t("flashcardTidyApplyAllFailed"));
    } finally {
      setApplying(false);
    }
  };

  const pendingOutliers =
    result?.outliers.filter((o) => !movedIds.has(o.cardId)) ?? [];
  const pendingLemma =
    lemmaSuggestions.filter((s) => !lemmaAppliedIds.has(s.cardId)).length;
  const pendingFill = Math.max(0, curateNeeded - filledCount);
  const pendingRenameFlag =
    !!result?.suggestedSetName &&
    result.suggestedSetName.toLowerCase() !== set.name.toLowerCase() &&
    !renameApplied;
  const pendingRename = pendingRenameFlag ? 1 : 0;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              <Sparkles className="h-5 w-5 text-amber-600" />
              {t("flashcardTidyTitle")}
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {set.name} — {cards.length} {t("flashcardTidySetSubtitle")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!result && !loading && (
          <button
            type="button"
            onClick={() => void runTidy()}
            className="mt-4 w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("flashcardTidyReview")}
          </button>
        )}

        {loading && (
          <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-zinc-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("flashcardTidyLoadingSet")}
          </div>
        )}

        {result && !loading && (
          <div className="mt-4 space-y-3">
            {result.setNameReason ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {result.setNameReason}
              </p>
            ) : null}

            <FlashcardTidyApplyPanel
              pendingRenames={pendingRename}
              pendingMoves={pendingOutliers.length}
              pendingLemma={pendingLemma}
              pendingFill={pendingFill}
              movePreviews={pendingOutliers.map((o) => ({
                id: o.cardId,
                word: o.word,
                detail: o.suggestedSetName,
                done: movedIds.has(o.cardId),
              }))}
              lemmaPreviews={lemmaSuggestions}
              appliedLemmaIds={lemmaAppliedIds}
              applying={applying}
              lemmaLoading={lemmaLoading}
              lemmaProgress={lemmaProgress}
              fillProgress={fillProgress}
              onApplyAll={applyEverything}
            />
          </div>
        )}
      </div>
    </div>
  );
}
