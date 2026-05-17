"use client";

import { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "react-toastify";
import {
  getFlashcardSets,
  moveFlashcardToSet,
  tidyFlashcardSet,
  updateFlashcardSet,
  type Flashcard,
  type FlashcardSet,
} from "@/lib/flashcard-storage";
import { resolveToExistingBucket, type TidySetResult } from "@/lib/flashcard-set-ai";

type Props = {
  set: FlashcardSet;
  cards: Flashcard[];
  onClose: () => void;
  onApplied: () => void;
};

export function FlashcardTidyModal({ set, cards, onClose, onApplied }: Props) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TidySetResult | null>(null);
  const [applying, setApplying] = useState(false);
  const [renameApplied, setRenameApplied] = useState(false);
  const [movedIds, setMovedIds] = useState<Set<string>>(new Set());

  const runTidy = async () => {
    setLoading(true);
    setResult(null);
    setRenameApplied(false);
    setMovedIds(new Set());
    try {
      const data = await tidyFlashcardSet(set.id);
      setResult(data);
    } catch {
      toast.error("Could not analyze this set");
    } finally {
      setLoading(false);
    }
  };

  const resolveSetId = async (
    name: string,
    cache: Map<string, string>,
  ): Promise<string | null> => {
    const key = name.toLowerCase();
    if (cache.has(key)) return cache.get(key)!;
    const loaded = await getFlashcardSets();
    const snapshots = loaded.map((s) => ({
      id: s.id,
      name: s.name,
      sampleWords: [] as string[],
      cardCount: s.cardCount ?? 0,
    }));
    const bucket = resolveToExistingBucket(name, snapshots);
    if (bucket) {
      cache.set(key, bucket.id);
      cache.set(bucket.name.toLowerCase(), bucket.id);
      return bucket.id;
    }
    const found = loaded.find((s) => s.name.toLowerCase() === key);
    if (found) {
      cache.set(key, found.id);
      return found.id;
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

  const applyMove = async (cardId: string, targetSetName: string) => {
    setApplying(true);
    try {
      const cache = new Map<string, string>();
      const targetId = await resolveSetId(targetSetName, cache);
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

  const applyAllMoves = async () => {
    if (!result?.outliers.length) return;
    setApplying(true);
    try {
      const cache = new Map<string, string>();
      for (const o of result.outliers) {
        if (movedIds.has(o.cardId)) continue;
        const targetId = await resolveSetId(o.suggestedSetName, cache);
        if (!targetId) continue;
        await moveFlashcardToSet(o.cardId, targetId);
        setMovedIds((prev) => new Set(prev).add(o.cardId));
      }
      toast.success("Moves applied");
      onApplied();
    } catch {
      toast.error("Some moves failed");
    } finally {
      setApplying(false);
    }
  };

  const pendingOutliers =
    result?.outliers.filter((o) => !movedIds.has(o.cardId)) ?? [];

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
              Tidy up
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {set.name} — {cards.length} cards · optional rename or moves (you approve each)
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
            Review suggestions
          </button>
        )}

        {loading && (
          <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-zinc-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            Looking for gentle tidy ideas…
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-4">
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
                      onClick={() => void applyAllMoves()}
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
                          onClick={() => void applyMove(o.cardId, o.suggestedSetName)}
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
          </div>
        )}
      </div>
    </div>
  );
}
