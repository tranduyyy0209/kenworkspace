"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Sparkles, Trash2, Wrench, X } from "lucide-react";
import { toast } from "react-toastify";
import { applyFlashcardReview, reviewFlashcards } from "@/lib/flashcard-storage";
import type { FlashcardReviewSuggestion } from "@/lib/flashcard-review";

type Props = {
  /** Review one collection; omit for the whole library. */
  setId?: string;
  title: string;
  cardCount: number;
  onClose: () => void;
  onApplied: () => void;
};

const FIELDS = [
  ["word", "Word"],
  ["partOfSpeech", "Type"],
  ["definition", "Meaning"],
  ["example", "Example"],
] as const;

/** AI review: fix broken cards and drop low-value words. Nothing changes until "Apply". */
export function FlashcardReviewModal({ setId, title, cardCount, onClose, onApplied }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<FlashcardReviewSuggestion[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    reviewFlashcards(setId)
      .then(({ suggestions: s }) => {
        if (cancelled) return;
        setSuggestions(s);
        setPicked(new Set(s.map((x) => x.cardId)));
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Review failed.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [setId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !applying) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [applying, onClose]);

  const fixes = useMemo(() => suggestions.filter((s) => s.action === "fix"), [suggestions]);
  const deletes = useMemo(() => suggestions.filter((s) => s.action === "delete"), [suggestions]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleGroup = (group: FlashcardReviewSuggestion[]) =>
    setPicked((prev) => {
      const next = new Set(prev);
      const allOn = group.every((s) => next.has(s.cardId));
      for (const s of group) {
        if (allOn) next.delete(s.cardId);
        else next.add(s.cardId);
      }
      return next;
    });

  const apply = async () => {
    const items = suggestions
      .filter((s) => picked.has(s.cardId))
      .map(({ cardId, action, word, partOfSpeech, definition, example }) => ({
        cardId,
        action,
        word,
        partOfSpeech,
        definition,
        example,
      }));
    if (items.length === 0) return;
    setApplying(true);
    try {
      const { fixed, deleted } = await applyFlashcardReview(items);
      const parts = [
        fixed ? `fixed ${fixed}` : "",
        deleted ? `removed ${deleted}` : "",
      ].filter(Boolean);
      toast.success(parts.length ? `Library updated: ${parts.join(", ")}.` : "Nothing changed.");
      onApplied();
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not apply changes.");
    } finally {
      setApplying(false);
    }
  };

  const pickedCount = suggestions.filter((s) => picked.has(s.cardId)).length;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-3 sm:p-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !applying) onClose();
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <header className="flex items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4 dark:border-zinc-800">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              <Sparkles className="h-4 w-4 text-amber-600" aria-hidden />
              Review words · {title}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              AI checks word forms, meanings and examples, and flags words too basic or too rare to
              keep. Nothing changes until you apply.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {loading ? (
            <div className="flex flex-col items-center gap-2 py-16 text-sm text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              Reviewing {cardCount} words… (about 10–30 seconds)
            </div>
          ) : error ? (
            <p className="py-10 text-center text-sm text-red-600 dark:text-red-400">{error}</p>
          ) : suggestions.length === 0 ? (
            <p className="py-16 text-center text-sm text-zinc-600 dark:text-zinc-300">
              All {cardCount} words look good. Nothing to fix.
            </p>
          ) : (
            <div className="space-y-6">
              {fixes.length > 0 ? (
                <section>
                  <GroupHeader
                    icon={<Wrench className="h-4 w-4" aria-hidden />}
                    label={`Fix (${fixes.length})`}
                    allOn={fixes.every((s) => picked.has(s.cardId))}
                    onToggle={() => toggleGroup(fixes)}
                  />
                  <ul className="space-y-2">
                    {fixes.map((s) => (
                      <li key={s.cardId}>
                        <label className="flex cursor-pointer gap-3 rounded-xl border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800/50">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 shrink-0 accent-zinc-900 dark:accent-zinc-100"
                            checked={picked.has(s.cardId)}
                            onChange={() => toggle(s.cardId)}
                          />
                          <div className="min-w-0 flex-1 text-sm">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {s.current.word}
                            </p>
                            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{s.reason}</p>
                            <dl className="mt-2 space-y-1.5">
                              {FIELDS.map(([key, label]) =>
                                s[key] ? (
                                  <div key={key} className="grid grid-cols-[4.5rem_1fr] gap-2 text-xs">
                                    <dt className="pt-0.5 font-medium text-zinc-400">{label}</dt>
                                    <dd className="min-w-0">
                                      <span className="block text-red-600/80 line-through dark:text-red-400/80">
                                        {s.current[key] || "—"}
                                      </span>
                                      <span className="block text-emerald-700 dark:text-emerald-300">
                                        {s[key]}
                                      </span>
                                    </dd>
                                  </div>
                                ) : null,
                              )}
                            </dl>
                          </div>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {deletes.length > 0 ? (
                <section>
                  <GroupHeader
                    icon={<Trash2 className="h-4 w-4" aria-hidden />}
                    label={`Remove (${deletes.length})`}
                    allOn={deletes.every((s) => picked.has(s.cardId))}
                    onToggle={() => toggleGroup(deletes)}
                  />
                  <ul className="grid gap-2 sm:grid-cols-2">
                    {deletes.map((s) => (
                      <li key={s.cardId}>
                        <label className="flex h-full cursor-pointer gap-3 rounded-xl border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800/50">
                          <input
                            type="checkbox"
                            className="mt-1 h-4 w-4 shrink-0 accent-zinc-900 dark:accent-zinc-100"
                            checked={picked.has(s.cardId)}
                            onChange={() => toggle(s.cardId)}
                          />
                          <div className="min-w-0 text-sm">
                            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                              {s.current.word}
                            </p>
                            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{s.reason}</p>
                          </div>
                        </label>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-zinc-100 px-5 py-3 dark:border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            disabled={applying}
            className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {suggestions.length === 0 ? "Close" : "Cancel"}
          </button>
          {suggestions.length > 0 ? (
            <button
              type="button"
              onClick={() => void apply()}
              disabled={applying || pickedCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {applying ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
              Apply {pickedCount} change{pickedCount === 1 ? "" : "s"}
            </button>
          ) : null}
        </footer>
      </div>
    </div>
  );
}

function GroupHeader({
  icon,
  label,
  allOn,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  allOn: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
        {icon}
        {label}
      </h3>
      <button
        type="button"
        onClick={onToggle}
        className="text-xs font-medium text-zinc-500 underline-offset-2 hover:underline"
      >
        {allOn ? "Untick all" : "Tick all"}
      </button>
    </div>
  );
}
