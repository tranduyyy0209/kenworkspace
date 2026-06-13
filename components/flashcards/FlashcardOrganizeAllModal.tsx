"use client";

import { useState } from "react";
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
  runFlashcardBulkMutation,
  tidyAllFlashcardSets,
  updateFlashcardSet,
  type Flashcard,
} from "@/lib/flashcard-storage";
import { type TidyAllResult } from "@/lib/flashcard-set-ai";

type Props = {
  setCount: number;
  cardCount: number;
  onClose: () => void;
  onApplied: () => void;
};

export function FlashcardOrganizeAllModal({
  setCount,
  cardCount,
  onClose,
  onApplied,
}: Props) {
  const { t } = useI18n();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TidyAllResult | null>(null);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [curateNeeded, setCurateNeeded] = useState(0);
  const [applying, setApplying] = useState(false);
  const [renamedSetIds, setRenamedSetIds] = useState<Set<string>>(new Set());
  const [movedCardIds, setMovedCardIds] = useState<Set<string>>(new Set());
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

  const run = async () => {
    setLoading(true);
    setResult(null);
    setCards([]);
    setCurateNeeded(0);
    setRenamedSetIds(new Set());
    setMovedCardIds(new Set());
    setFillProgress(null);
    setFilledCount(0);
    setLemmaSuggestions([]);
    setLemmaAppliedIds(new Set());
    setLemmaProgress(null);
    setLemmaLoading(true);
    try {
      const [tidy, all, lemmas] = await Promise.all([
        tidyAllFlashcardSets(),
        getAllFlashcards(),
        fetchLemmaTidySuggestions().catch(() => [] as LemmaTidySuggestion[]),
      ]);
      setResult(tidy);
      setCards(all);
      setCurateNeeded(countFlashcardsNeedingCurate(all));
      setLemmaSuggestions(lemmas);
    } catch {
      toast.error(t("flashcardTidyLoadFailed"));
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

  const applyRenames = async (silent = false) => {
    if (!result?.setRenames.length) return;
    for (const r of result.setRenames) {
      if (renamedSetIds.has(r.setId)) continue;
      await updateFlashcardSet(r.setId, r.suggestedSetName);
      setRenamedSetIds((prev) => new Set(prev).add(r.setId));
    }
    if (!silent) toast.success(t("flashcardTidyRenamesDone"));
  };

  const applyMoves = async (silent = false) => {
    if (!result?.moves.length) return;
    await runFlashcardBulkMutation(async () => {
      const cache = new Map<string, string>();
      for (const m of result.moves) {
        if (movedCardIds.has(m.cardId)) continue;
        const targetId = await resolveSetId(
          m.suggestedSetName,
          cache,
          m.targetAction,
        );
        if (!targetId) continue;
        await moveFlashcardToSet(m.cardId, targetId);
        setMovedCardIds((prev) => new Set(prev).add(m.cardId));
      }
    });
    if (!silent) toast.success(t("flashcardTidyMovesDone"));
  };

  const applyFillAll = async (silent = false) => {
    const fresh = await getAllFlashcards();
    setCards(fresh);
    const needed = countFlashcardsNeedingCurate(fresh);
    if (needed <= 0) {
      setCurateNeeded(0);
      if (!silent) toast.info(t("flashcardTidyFillAllComplete"));
      return;
    }
    setCurateNeeded(needed);
    const bulk = await curateFlashcardsBulk(fresh, {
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
    const fresh = await getAllFlashcards();
    setCards(fresh);
    const bulk = await applyLemmaTidyBulk(fresh, pending, {
      onProgress: setLemmaProgress,
    });
    setLemmaAppliedIds((prev) => {
      const next = new Set(prev);
      for (const row of pending) next.add(row.cardId);
      return next;
    });
    setLemmaProgress(null);
    if (!silent) {
      if (bulk.updated > 0) {
        toast.success(
          t("flashcardTidyLemmaResult").replace("{n}", String(bulk.updated)),
        );
      }
    }
  };

  const applyEverything = async () => {
    setApplying(true);
    try {
      await applyRenames(true);
      await applyMoves(true);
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

  const pendingRenames =
    result?.setRenames.filter((r) => !renamedSetIds.has(r.setId)) ?? [];
  const pendingMoves =
    result?.moves.filter((m) => !movedCardIds.has(m.cardId)) ?? [];
  const pendingLemma =
    lemmaSuggestions.filter((s) => !lemmaAppliedIds.has(s.cardId)).length;
  const pendingFill = Math.max(0, curateNeeded - filledCount);

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              <Sparkles className="h-5 w-5 text-amber-600" />
              {t("flashcardTidyTitle")}
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {t("flashcardTidyAllSubtitle")
                .replace("{sets}", String(setCount))
                .replace("{cards}", String(cardCount))}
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
            onClick={() => void run()}
            className="mt-4 w-full rounded-lg bg-zinc-900 py-2.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("flashcardTidyReview")}
          </button>
        )}

        {loading && (
          <div className="mt-6 flex flex-col items-center gap-2 py-10 text-sm text-zinc-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            {t("flashcardTidyLoading")}
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-3">
            {result.summary ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {result.summary}
              </p>
            ) : null}

            <FlashcardTidyApplyPanel
              pendingRenames={pendingRenames.length}
              pendingMoves={pendingMoves.length}
              pendingLemma={pendingLemma}
              pendingFill={pendingFill}
              movePreviews={pendingMoves.map((m) => ({
                id: m.cardId,
                word: m.word,
                detail: m.suggestedSetName,
                done: movedCardIds.has(m.cardId),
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
