"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";

type ParaEntry = { id: string; phrase1: string; phrase2: string; note: string };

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
}: {
  setId: string;
  testId: string;
  currentPart: number;
}) {
  const [entries, setEntries] = useState<ParaEntry[]>([]);
  const [phrase1, setPhrase1] = useState("");
  const [phrase2, setPhrase2] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    setEntries(loadEntries(setId, testId, currentPart));
    setPhrase1("");
    setPhrase2("");
    setNote("");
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

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Add form */}
      <form onSubmit={handleAdd} className="shrink-0 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Add paraphrase pair · Part {currentPart}
        </p>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={phrase1}
            onChange={(e) => setPhrase1(e.target.value)}
            placeholder="Phrase from passage…"
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 placeholder-zinc-400 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
          <span className="shrink-0 text-xs font-semibold text-zinc-400">=</span>
          <input
            type="text"
            value={phrase2}
            onChange={(e) => setPhrase2(e.target.value)}
            placeholder="Phrase from question…"
            className="flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 placeholder-zinc-400 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          />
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
      </form>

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
