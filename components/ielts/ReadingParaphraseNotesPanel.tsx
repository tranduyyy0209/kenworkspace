"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Plus, Sparkles, TextCursorInput, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/auth-context";

type ParaEntry = { id: string; phrase1: string; phrase2: string; note: string };
type ParaSuggestion = { phrase1: string; phrase2: string; note?: string };

function selectedText(): string {
  return window.getSelection()?.toString().trim() ?? "";
}

function storageKey(setId: string, testId: string, part: number) {
  return `reading-para-notes-v1:${setId}:${testId}:${part}`;
}

function loadEntries(setId: string, testId: string, part: number): ParaEntry[] {
  try {
    const raw = localStorage.getItem(storageKey(setId, testId, part));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as ParaEntry[];
  } catch {
    return [];
  }
}

function saveEntries(setId: string, testId: string, part: number, entries: ParaEntry[]) {
  try {
    localStorage.setItem(storageKey(setId, testId, part), JSON.stringify(entries));
  } catch {}
}

export function ReadingParaphraseNotesPanel({
  setId,
  testId,
  currentPart,
  passageText = "",
  getQuestionsText,
}: {
  setId: string;
  testId: string;
  currentPart: number;
  /** Passage text for the current part, used by the AI-suggest button. */
  passageText?: string;
  /** Reads the currently rendered question/answer text on demand (avoids stale closures). */
  getQuestionsText?: () => string;
}) {
  const [entries, setEntries] = useState<ParaEntry[]>([]);
  const [phrase1, setPhrase1] = useState("");
  const [phrase2, setPhrase2] = useState("");
  const [note, setNote] = useState("");
  const [suggestions, setSuggestions] = useState<ParaSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestError, setSuggestError] = useState<string | null>(null);

  useEffect(() => {
    setEntries(loadEntries(setId, testId, currentPart));
    setPhrase1("");
    setPhrase2("");
    setNote("");
    setSuggestions([]);
    setSuggestError(null);
  }, [setId, testId, currentPart]);

  const persist = (next: ParaEntry[]) => {
    setEntries(next);
    saveEntries(setId, testId, currentPart, next);
  };

  const handleAdd = (e: FormEvent) => {
    e.preventDefault();
    const p1 = phrase1.trim();
    const p2 = phrase2.trim();
    if (!p1 || !p2) return;
    const entry: ParaEntry = {
      id: Math.random().toString(36).slice(2),
      phrase1: p1,
      phrase2: p2,
      note: note.trim(),
    };
    persist([...entries, entry]);
    setPhrase1("");
    setPhrase2("");
    setNote("");
  };

  const handleDelete = (id: string) => {
    persist(entries.filter((e) => e.id !== id));
  };

  const acceptSuggestion = (s: ParaSuggestion) => {
    persist([
      ...entries,
      { id: Math.random().toString(36).slice(2), phrase1: s.phrase1, phrase2: s.phrase2, note: s.note ?? "" },
    ]);
    setSuggestions((prev) => prev.filter((x) => x !== s));
  };

  const handleSuggest = async () => {
    const questionsText = getQuestionsText?.().trim() ?? "";
    if (!passageText.trim() || !questionsText) return;
    setSuggestLoading(true);
    setSuggestError(null);
    try {
      const res = await authFetch("/api/reading/paraphrase-suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passageText, questionsText, locale: "vi" }),
      });
      const data = (await res.json()) as { pairs?: ParaSuggestion[]; error?: string };
      if (!res.ok || !data.pairs) {
        setSuggestError(data.error?.trim() || "Could not get suggestions.");
        return;
      }
      const existingKeys = new Set(entries.map((e) => `${e.phrase1}|${e.phrase2}`));
      setSuggestions(data.pairs.filter((p) => !existingKeys.has(`${p.phrase1}|${p.phrase2}`)));
    } catch {
      setSuggestError("Could not get suggestions.");
    } finally {
      setSuggestLoading(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Add form */}
      <form onSubmit={handleAdd} className="shrink-0 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
            Add paraphrase pair · Part {currentPart}
          </p>
          {getQuestionsText ? (
            <button
              type="button"
              onClick={handleSuggest}
              disabled={suggestLoading || !passageText.trim()}
              className="flex shrink-0 items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] font-semibold text-violet-700 transition hover:bg-violet-100 disabled:opacity-40 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-300"
              title="Suggest paraphrase pairs with AI"
            >
              {suggestLoading ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              Suggest with AI
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={phrase1}
            onChange={(e) => setPhrase1(e.target.value)}
            placeholder="Phrase from passage…"
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 placeholder-zinc-400 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setPhrase1(selectedText() || phrase1)}
            className="shrink-0 rounded-lg border border-zinc-200 p-1.5 text-zinc-400 transition hover:border-zinc-400 hover:text-zinc-700 dark:border-zinc-700 dark:hover:text-zinc-200"
            title="Dùng đoạn đang bôi đen"
          >
            <TextCursorInput className="h-3.5 w-3.5" />
          </button>
          <span className="shrink-0 text-xs font-semibold text-zinc-400">=</span>
          <input
            type="text"
            value={phrase2}
            onChange={(e) => setPhrase2(e.target.value)}
            placeholder="Phrase from question…"
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 placeholder-zinc-400 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setPhrase2(selectedText() || phrase2)}
            className="shrink-0 rounded-lg border border-zinc-200 p-1.5 text-zinc-400 transition hover:border-zinc-400 hover:text-zinc-700 dark:border-zinc-700 dark:hover:text-zinc-200"
            title="Dùng đoạn đang bôi đen"
          >
            <TextCursorInput className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note: Q number, context… (optional)"
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 placeholder-zinc-400 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <button
            type="submit"
            disabled={!phrase1.trim() || !phrase2.trim()}
            className="flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
        {suggestError ? (
          <p className="mt-1.5 text-[11px] text-red-500">{suggestError}</p>
        ) : null}
      </form>

      {/* AI suggestions, pending review */}
      {suggestions.length > 0 ? (
        <div className="shrink-0 space-y-1.5 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-violet-600 dark:text-violet-400">
            AI suggestions — review &amp; add
          </p>
          {suggestions.map((s, i) => (
            <div
              key={`${s.phrase1}|${s.phrase2}|${i}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-violet-100 bg-violet-50/60 px-3 py-2 dark:border-violet-900/50 dark:bg-violet-950/20"
            >
              <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                {s.phrase1}
              </span>
              <span className="text-xs text-zinc-400">=</span>
              <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                {s.phrase2}
              </span>
              {s.note ? (
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">{s.note}</span>
              ) : null}
              <button
                type="button"
                onClick={() => acceptSuggestion(s)}
                className="ml-auto flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* List */}
      <div className="flex-1 px-4 py-3">
        {entries.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-400 dark:text-zinc-500">
            No paraphrase pairs yet. Paste two phrases above and add them here.
          </p>
        ) : (
          <div className="space-y-2">
            {entries.map((entry) => (
              <div
                key={entry.id}
                className="group relative rounded-xl border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-700 dark:bg-zinc-900"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    {entry.phrase1}
                  </span>
                  <span className="text-xs text-zinc-400">=</span>
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                    {entry.phrase2}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="ml-auto hidden rounded p-0.5 text-zinc-300 hover:text-red-500 group-hover:block dark:text-zinc-600"
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {entry.note ? (
                  <p className="mt-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {entry.note}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
