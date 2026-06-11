"use client";

import { useState } from "react";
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

  const applyAllRenames = async () => {
    if (!result?.setRenames.length) return;
    setApplying(true);
    try {
      await applyRenames();
      onApplied();
    } catch {
      toast.error(t("flashcardTidyRenamesFailed"));
    } finally {
      setApplying(false);
    }
  };

  const applyAllMoves = async () => {
    if (!result?.moves.length) return;
    setApplying(true);
    try {
      await applyMoves();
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
  const hasPendingWork =
    pendingRenames.length > 0 ||
    pendingMoves.length > 0 ||
    pendingLemma > 0 ||
    pendingFill > 0;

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
          <div className="mt-4 space-y-4">
            {hasPendingWork ? (
              <button
                type="button"
                disabled={applying}
                onClick={() => void applyEverything()}
                className="w-full rounded-lg border border-sky-200 bg-sky-50 py-2.5 text-sm font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-100 dark:hover:bg-sky-950/60"
              >
                {applying ? t("flashcardTidyApplying") : t("flashcardTidyApplyAll")}
              </button>
            ) : null}

            {result.summary ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                {result.summary}
              </p>
            ) : null}

            {result.setRenames.length > 0 ? (
              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    {t("flashcardTidyRenames")} ({pendingRenames.length}{" "}
                    {t("flashcardTidyFillLeft")})
                  </h3>
                  {pendingRenames.length > 0 ? (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void applyAllRenames()}
                      className="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-200"
                    >
                      {t("flashcardTidyApplyAllSection")}
                    </button>
                  ) : null}
                </div>
                <ul className="max-h-36 space-y-2 overflow-y-auto">
                  {result.setRenames.map((r) => (
                    <li
                      key={r.setId}
                      className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700"
                    >
                      <p className="text-zinc-500 line-through">{r.currentName}</p>
                      <p className="font-medium text-zinc-900 dark:text-zinc-100">
                        → {r.suggestedSetName}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">{r.reason}</p>
                      {renamedSetIds.has(r.setId) ? (
                        <span className="text-xs text-emerald-600">
                          {t("flashcardTidyDone")}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-zinc-500">{t("flashcardTidyNamesOk")}</p>
            )}

            {result.moves.length > 0 ? (
              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    {t("flashcardTidyMoves")} ({pendingMoves.length}{" "}
                    {t("flashcardTidyFillLeft")})
                  </h3>
                  {pendingMoves.length > 0 ? (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void applyAllMoves()}
                      className="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-200"
                    >
                      {t("flashcardTidyApplyAllSection")}
                    </button>
                  ) : null}
                </div>
                <ul className="max-h-48 space-y-2 overflow-y-auto">
                  {result.moves.map((m) => (
                    <li
                      key={m.cardId}
                      className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-700"
                    >
                      <p className="font-medium">{m.word}</p>
                      <p className="text-xs text-zinc-500">
                        {m.fromSetName} → {m.suggestedSetName}
                        {m.targetAction === "create" ? (
                          <span className="ml-1 text-amber-700 dark:text-amber-300">
                            ({t("flashcardTidyNewCollection")})
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">{m.reason}</p>
                      {movedCardIds.has(m.cardId) ? (
                        <span className="text-xs text-emerald-600">
                          {t("flashcardTidyDone")}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                {t("flashcardTidyNoMoves")}
              </p>
            )}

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
