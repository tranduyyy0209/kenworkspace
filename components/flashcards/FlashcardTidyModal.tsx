"use client";

import { useEffect, useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "react-toastify";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardTidyFillSection } from "@/components/flashcards/FlashcardTidyFillSection";
import { FlashcardTidyLemmaSection } from "@/components/flashcards/FlashcardTidyLemmaSection";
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

  const applyRename = async () => {
    if (!result?.suggestedSetName || renameApplied) return;
    setApplying(true);
    try {
      await updateFlashcardSet(set.id, result.suggestedSetName);
      setRenameApplied(true);
      toast.success("Set renamed");
      onApplied();
    } catch {
      toast.error("Rename failed");
    } finally {
      setApplying(false);
    }
  };

  const applyMove = async (
    cardId: string,
    targetSetName: string,
    targetAction?: "existing" | "create",
  ) => {
    setApplying(true);
    try {
      const cache = new Map<string, string>();
      const targetId = await resolveSetId(targetSetName, cache, targetAction);
      if (!targetId) {
        toast.error("Target collection not found");
        return;
      }
      await moveFlashcardToSet(cardId, targetId);
      setMovedIds((prev) => new Set(prev).add(cardId));
      toast.success("Card moved");
      onApplied();
    } catch {
      toast.error("Move failed");
    } finally {
      setApplying(false);
    }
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

  const applyAllMovesClick = async () => {
    if (!result?.outliers.length) return;
    setApplying(true);
    try {
      await applyAllMoves();
      onApplied();
    } catch {
      toast.error(t("flashcardTidyMovesFailed"));
    } finally {
      setApplying(false);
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

  const applyLemmaAllClick = async () => {
    setApplying(true);
    try {
      await applyLemmaAll();
      onApplied();
    } catch {
      toast.error(t("flashcardTidyLemmaFailed"));
    } finally {
      setApplying(false);
    }
  };

  const applyFillAllClick = async () => {
    setApplying(true);
    try {
      await applyFillAll();
      onApplied();
    } catch {
      toast.error(t("flashcardTidyFillFailed"));
    } finally {
      setApplying(false);
    }
  };

  const applyEverything = async () => {
    setApplying(true);
    try {
      if (result?.suggestedSetName && !renameApplied) {
        await updateFlashcardSet(set.id, result.suggestedSetName);
        setRenameApplied(true);
      }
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
  const pendingRename =
    result?.suggestedSetName &&
    result.suggestedSetName.toLowerCase() !== set.name.toLowerCase() &&
    !renameApplied;
  const hasPendingWork =
    !!pendingRename ||
    pendingOutliers.length > 0 ||
    pendingLemma > 0 ||
    pendingFill > 0;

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

        {curateNeeded > 0 && !loading && !result ? (
          <div className="mt-3">
            <FlashcardTidyFillSection
              neededCount={curateNeeded}
              applying={applying}
              fillProgress={fillProgress}
              filledDone={filledCount}
              onFillAll={() => void applyFillAllClick()}
            />
          </div>
        ) : null}

        {loading && (
          <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-zinc-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("flashcardTidyLoadingSet")}
          </div>
        )}

        {(result || curateNeeded > 0) && !loading && result && (
          <div className="mt-4 space-y-4">
            {hasPendingWork && result ? (
              <button
                type="button"
                disabled={applying}
                onClick={() => void applyEverything()}
                className="w-full rounded-lg border border-sky-200 bg-sky-50 py-2.5 text-sm font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-950/60"
              >
                {applying ? t("flashcardTidyApplying") : t("flashcardTidyApplyAll")}
              </button>
            ) : null}

            {result ? (
              <>
            {result.suggestedSetName &&
            result.suggestedSetName.toLowerCase() !== set.name.toLowerCase() ? (
              <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2.5 dark:border-amber-800/50 dark:bg-amber-950/20">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                  Suggested set name
                </p>
                <p className="mt-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  {result.suggestedSetName}
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {result.setNameReason}
                </p>
                <button
                  type="button"
                  disabled={applying || renameApplied}
                  onClick={() => void applyRename()}
                  className="mt-2 text-sm font-medium text-amber-900 underline-offset-2 hover:underline disabled:opacity-50 dark:text-amber-200"
                >
                  {renameApplied ? "Renamed" : "Apply rename"}
                </button>
              </div>
            ) : (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Set name looks OK. {result.setNameReason}
              </p>
            )}

            {result.outliers.length > 0 ? (
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    May fit better elsewhere ({pendingOutliers.length} left)
                  </p>
                  {pendingOutliers.length > 1 ? (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void applyAllMovesClick()}
                      className="text-xs font-medium text-zinc-700 underline-offset-2 hover:underline dark:text-zinc-300"
                    >
                      Move all
                    </button>
                  ) : null}
                </div>
                <ul className="max-h-48 space-y-2 overflow-y-auto">
                  {result.outliers.map((o) => (
                    <li
                      key={o.cardId}
                      className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700"
                    >
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">
                        {o.word}
                      </p>
                      <p className="text-xs text-zinc-500">
                        → {o.suggestedSetName}{" "}
                        {o.targetAction === "create" ? (
                          <span className="text-amber-700 dark:text-amber-300">
                            (new collection)
                          </span>
                        ) : null}{" "}
                        <span className="text-zinc-400">({o.register})</span>
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">{o.reason}</p>
                      {movedIds.has(o.cardId) ? (
                        <span className="mt-1 inline-block text-xs text-emerald-600">
                          Moved
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={applying}
                          onClick={() =>
                            void applyMove(o.cardId, o.suggestedSetName, o.targetAction)
                          }
                          className="mt-1 text-xs font-medium text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-200"
                        >
                          Move
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                No obvious misfits — cards look like one brain mode.
              </p>
            )}
              </>
            ) : null}

            <FlashcardTidyLemmaSection
              suggestions={lemmaSuggestions}
              appliedIds={lemmaAppliedIds}
              applying={applying}
              loading={lemmaLoading}
              progress={lemmaProgress}
              onApplyAll={() => void applyLemmaAllClick()}
            />

            <FlashcardTidyFillSection
              neededCount={curateNeeded}
              applying={applying}
              fillProgress={fillProgress}
              filledDone={filledCount}
              onFillAll={() => void applyFillAllClick()}
            />
          </div>
        )}
      </div>
    </div>
  );
}
