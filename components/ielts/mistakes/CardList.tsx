"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "react-toastify";
import type { IeltsParaphraseCard } from "@/lib/ielts-mistakes/types";
import { AutoTextarea, btnGhost, btnPrimary, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

const PAGE = 40;

function CardEditor({
  initial,
  onSave,
  onCancel,
}: {
  initial: { front: string; back: string };
  onSave: (v: { front: string; back: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const { t, errorText } = useMistakesT();
  const [front, setFront] = useState(initial.front);
  const [back, setBack] = useState(initial.back);
  const [saving, setSaving] = useState(false);
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <AutoTextarea value={front} onChange={(e) => setFront(e.target.value)} placeholder={t("cardFront")} autoFocus />
        <AutoTextarea value={back} onChange={(e) => setBack(e.target.value)} placeholder={t("cardBack")} />
      </div>
      <div className="flex gap-1">
        <button
          type="button"
          className={btnGhost}
          disabled={saving || !front.trim()}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave({ front: front.trim(), back: back.trim() });
            } catch (e) {
              toast.error(errorText(e, "saveFailed"));
            } finally {
              setSaving(false);
            }
          }}
        >
          <Check className="h-3 w-3" aria-hidden /> {t("save")}
        </button>
        <button type="button" className={btnGhost} onClick={onCancel}>
          <X className="h-3 w-3" aria-hidden /> {t("cancel")}
        </button>
      </div>
    </div>
  );
}

export function CardList({
  cards,
  now,
  onAdd,
  onEdit,
  onDelete,
}: {
  cards: IeltsParaphraseCard[];
  now: number;
  onAdd: (v: { front: string; back: string }) => Promise<unknown>;
  onEdit: (id: string, v: { front: string; back: string }) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}) {
  const { t, due, errorText } = useMistakesT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? cards.filter((c) => `${c.front} ${c.back} ${c.context}`.toLowerCase().includes(q))
      : cards;
    return [...list].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  }, [cards, query]);

  const learned = cards.filter((c) => c.box >= 4).length;

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {t("cardsTitle")} <span className="font-normal text-zinc-400">({cards.length})</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t("cardsLearned", { n: learned })}
          </p>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open ? (
        <div className="border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
              <input
                type="search"
                className={`${inputClass} pl-9`}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                placeholder={t("cardsSearch")}
              />
            </div>
            <button type="button" className={btnPrimary} onClick={() => setAdding(true)} disabled={adding}>
              <Plus className="h-4 w-4" aria-hidden /> {t("addCard")}
            </button>
          </div>

          {adding ? (
            <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
              <CardEditor
                initial={{ front: "", back: "" }}
                onCancel={() => setAdding(false)}
                onSave={async (v) => {
                  await onAdd(v);
                  setAdding(false);
                }}
              />
            </div>
          ) : null}

          <ul className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
            {filtered.slice(0, limit).map((c) => (
              <li key={c.id} className="px-4 py-2.5">
                {editingId === c.id ? (
                  <CardEditor
                    initial={{ front: c.front, back: c.back }}
                    onCancel={() => setEditingId(null)}
                    onSave={async (v) => {
                      await onEdit(c.id, v);
                      setEditingId(null);
                    }}
                  />
                ) : (
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-zinc-900 dark:text-zinc-50">
                        <span className="font-semibold">{c.front}</span>
                        <span className="mx-2 text-zinc-300">=</span>
                        <span className="text-sky-800 dark:text-sky-200">{c.back || "—"}</span>
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {c.context ? `${c.context} · ` : ""}
                        {t("cardDue", { when: due(c.dueAt, now) })}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <button type="button" className={btnGhost} onClick={() => setEditingId(c.id)} aria-label={t("editCard")}>
                        <Pencil className="h-3 w-3" aria-hidden />
                      </button>
                      <button
                        type="button"
                        className={btnGhost}
                        aria-label={t("deleteCard")}
                        onClick={() =>
                          void onDelete(c.id).catch((e) =>
                            toast.error(errorText(e, "deleteFailed")),
                          )
                        }
                      >
                        <Trash2 className="h-3 w-3" aria-hidden />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {filtered.length > limit ? (
            <div className="border-t border-zinc-100 p-3 text-center dark:border-zinc-800">
              <button type="button" className={btnGhost} onClick={() => setLimit((l) => l + PAGE)}>
                {t("showMoreCards")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
