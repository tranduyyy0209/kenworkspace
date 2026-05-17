"use client";

import { useState } from "react";
import { Loader2, Sparkles, X } from "lucide-react";
import { toast } from "react-toastify";
import {
  getFlashcardSets,
  moveFlashcardToSet,
  tidyAllFlashcardSets,
  updateFlashcardSet,
} from "@/lib/flashcard-storage";
import { resolveToExistingBucket, type TidyAllResult } from "@/lib/flashcard-set-ai";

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
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TidyAllResult | null>(null);
  const [applying, setApplying] = useState(false);
  const [renamedSetIds, setRenamedSetIds] = useState<Set<string>>(new Set());
  const [movedCardIds, setMovedCardIds] = useState<Set<string>>(new Set());

  const run = async () => {
    setLoading(true);
    setResult(null);
    setRenamedSetIds(new Set());
    setMovedCardIds(new Set());
    try {
      setResult(await tidyAllFlashcardSets());
    } catch {
      toast.error("Could not get tidy suggestions");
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

  const applyAllRenames = async () => {
    if (!result?.setRenames.length) return;
    setApplying(true);
    try {
      for (const r of result.setRenames) {
        if (renamedSetIds.has(r.setId)) continue;
        await updateFlashcardSet(r.setId, r.suggestedSetName);
        setRenamedSetIds((prev) => new Set(prev).add(r.setId));
      }
      toast.success("Set names updated");
      onApplied();
    } catch {
      toast.error("Some renames failed");
    } finally {
      setApplying(false);
    }
  };

  const applyAllMoves = async () => {
    if (!result?.moves.length) return;
    setApplying(true);
    try {
      const cache = new Map<string, string>();
      for (const m of result.moves) {
        if (movedCardIds.has(m.cardId)) continue;
        const targetId = await resolveSetId(m.suggestedSetName, cache);
        if (!targetId) continue;
        await moveFlashcardToSet(m.cardId, targetId);
        setMovedCardIds((prev) => new Set(prev).add(m.cardId));
      }
      toast.success("Cards moved");
      onApplied();
    } catch {
      toast.error("Some moves failed");
    } finally {
      setApplying(false);
    }
  };

  const pendingRenames =
    result?.setRenames.filter((r) => !renamedSetIds.has(r.setId)) ?? [];
  const pendingMoves =
    result?.moves.filter((m) => !movedCardIds.has(m.cardId)) ?? [];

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
              Tidy up
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              {setCount} collections · {cardCount} cards — gentle suggestions only; you choose what to apply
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
            Review suggestions
          </button>
        )}

        {loading && (
          <div className="mt-6 flex flex-col items-center gap-2 py-10 text-sm text-zinc-500">
            <Loader2 className="h-6 w-6 animate-spin" />
            Looking at your collections…
          </div>
        )}

        {result && (
          <div className="mt-4 space-y-4">
            {result.summary ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">{result.summary}</p>
            ) : null}

            {result.setRenames.length > 0 ? (
              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Clearer names ({pendingRenames.length} left)
                  </h3>
                  {pendingRenames.length > 0 ? (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void applyAllRenames()}
                      className="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-200"
                    >
                      Apply all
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
                        <span className="text-xs text-emerald-600">Done</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-zinc-500">Set names look fine.</p>
            )}

            {result.moves.length > 0 ? (
              <section>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    May fit better elsewhere ({pendingMoves.length} left)
                  </h3>
                  {pendingMoves.length > 0 ? (
                    <button
                      type="button"
                      disabled={applying}
                      onClick={() => void applyAllMoves()}
                      className="text-xs font-medium text-zinc-800 underline-offset-2 hover:underline dark:text-zinc-200"
                    >
                      Move all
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
                      </p>
                      <p className="mt-0.5 text-xs text-zinc-500">{m.reason}</p>
                      {movedCardIds.has(m.cardId) ? (
                        <span className="text-xs text-emerald-600">Moved</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">
                No cross-set moves suggested.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
