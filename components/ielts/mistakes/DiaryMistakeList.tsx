"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Eye, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { DIARY_MISTAKE_KINDS, type DiaryMistake, type DiaryMistakeKind } from "@/lib/diary-mistakes/shared";
import { btnGhost } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

const PAGE = 12;

type Filter = "all" | "done" | DiaryMistakeKind;

/** Every diary mistake. The fix stays hidden until it was typed right once, or asked for. */
export function DiaryMistakeList({
  items,
  now,
  onDismiss,
}: {
  items: DiaryMistake[];
  now: number;
  onDismiss: (id: string) => Promise<void>;
}) {
  const { t, due, errorText, locale } = useMistakesT();
  const [open, setOpen] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const learning = useMemo(() => items.filter((m) => !m.masteredAt), [items]);
  const doneCount = items.length - learning.length;
  const filters = useMemo(() => {
    const kinds = DIARY_MISTAKE_KINDS.map((k) => ({
      id: k as Filter,
      label: t(`diaryKind_${k}`),
      n: learning.filter((m) => m.kind === k).length,
    }));
    return [
      { id: "all" as Filter, label: t("diaryLearning"), n: learning.length },
      ...kinds,
      { id: "done" as Filter, label: t("mastered"), n: doneCount },
    ].filter((f) => f.id === "all" || f.n > 0);
  }, [learning, doneCount, t]);

  // The chosen group can empty while practising: fall back to all.
  const active = filters.some((f) => f.id === filter) ? filter : "all";
  const visible =
    active === "all"
      ? learning
      : active === "done"
        ? items.filter((m) => m.masteredAt)
        : learning.filter((m) => m.kind === active);

  if (!items.length) return null;

  const day = (ymd: string) =>
    new Date(`${ymd}T12:00:00`).toLocaleDateString(locale === "vi" ? "vi-VN" : "en-GB", {
      day: "numeric",
      month: "short",
    });

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {t("diaryListTitle")} <span className="font-normal text-zinc-400">({items.length})</span>
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t("diaryListStats", { left: learning.length, done: doneCount })}
          </p>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open ? (
        <div className="border-t border-zinc-100 dark:border-zinc-800">
          <div className="flex flex-wrap gap-1.5 px-4 py-3">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={active === f.id}
                onClick={() => {
                  setFilter(f.id);
                  setLimit(PAGE);
                }}
                className={`cursor-pointer rounded-full px-2.5 py-1 text-xs font-medium transition ${
                  active === f.id
                    ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                }`}
              >
                {f.label} <span className="tabular-nums opacity-70">{f.n}</span>
              </button>
            ))}
          </div>

          <ul className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800">
            {visible.slice(0, limit).map((m) => {
              const revealed = m.streak > 0 || Boolean(m.masteredAt) || shown.has(m.id);
              const meta = [
                t(`diaryKind_${m.kind}`),
                m.diaryDate ? day(m.diaryDate) : "",
                m.seenCount > 1 ? t("diarySeen", { n: m.seenCount }) : "",
                m.masteredAt ? "" : t("cardDue", { when: due(m.dueAt, now) }),
              ].filter(Boolean);
              return (
                <li key={m.id} className="flex items-start gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-relaxed">
                      <span className="text-rose-700 dark:text-rose-300">{m.wrote}</span>
                      <span className="mx-2 text-zinc-400">→</span>
                      {revealed ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300">{m.correct}</span>
                      ) : (
                        <button
                          type="button"
                          className={`${btnGhost} align-baseline`}
                          onClick={() => setShown((s) => new Set(s).add(m.id))}
                        >
                          <Eye className="h-3 w-3" aria-hidden /> {t("diaryReveal")}
                        </button>
                      )}
                    </p>
                    {revealed && m.tip ? (
                      <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">{m.tip}</p>
                    ) : null}
                    <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">{meta.join(" · ")}</p>
                  </div>
                  {m.masteredAt ? (
                    <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-500" aria-label={t("mastered")} />
                  ) : confirmingId === m.id ? (
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        className={`${btnGhost} !text-rose-600 dark:!text-rose-400`}
                        onClick={() => {
                          setConfirmingId(null);
                          onDismiss(m.id).catch((e) => toast.error(errorText(e, "deleteFailed")));
                        }}
                      >
                        {t("diaryNotMistake")}
                      </button>
                      <button type="button" className={btnGhost} onClick={() => setConfirmingId(null)}>
                        {t("cancelDelete")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`${btnGhost} shrink-0`}
                      aria-label={t("diaryNotMistake")}
                      title={t("diaryNotMistake")}
                      onClick={() => setConfirmingId(m.id)}
                    >
                      <Trash2 className="h-3 w-3" aria-hidden />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {visible.length > limit ? (
            <div className="border-t border-zinc-100 p-3 text-center dark:border-zinc-800">
              <button type="button" className={btnGhost} onClick={() => setLimit((l) => l + PAGE)}>
                {t("showMore", { n: Math.min(PAGE, visible.length - limit) })}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
