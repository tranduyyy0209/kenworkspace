"use client";

import { useMemo, useState } from "react";
import { Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import { toast } from "react-toastify";
import { IELTS_MISTAKE_CATEGORIES, ruleNumber, type IeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";
import { REDO_DONE_STAGE, isDue } from "@/lib/ielts-mistakes/schedule";
import {
  IELTS_MISTAKE_SKILLS,
  IELTS_MISTAKE_SKILL_LABELS,
  formatMistakeWhere,
  type IeltsMistake,
  type IeltsMistakeSkill,
} from "@/lib/ielts-mistakes/types";
import { CategoryChip, btnGhost, inputClass } from "@/components/ielts/mistakes/mistake-ui";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

export type MistakeFilter = {
  skill: IeltsMistakeSkill | "all";
  category: IeltsMistakeCategory | "all";
  query: string;
};

const PAGE = 30;

function RedoBadge({ m, now }: { m: IeltsMistake; now: number }) {
  const { t, due } = useMistakesT();
  if (m.redoStage >= REDO_DONE_STAGE) {
    return <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">{t("mastered")}</span>;
  }
  if (!m.redoDueAt) {
    return <span className="text-[11px] text-zinc-400">{t("notRedoable")}</span>;
  }
  return (
    <span
      className={`text-[11px] ${
        isDue(m.redoDueAt, now) ? "font-semibold text-rose-600 dark:text-rose-300" : "text-zinc-500 dark:text-zinc-400"
      }`}
    >
      {t("redoDue", { when: due(m.redoDueAt, now) })}
      {m.redoAttempts > 0 ? ` · ${m.redoStage}/3` : ""}
    </span>
  );
}

export function MistakeList({
  mistakes,
  now,
  filter,
  onFilterChange,
  onEdit,
  onDelete,
  onRedo,
}: {
  mistakes: IeltsMistake[];
  now: number;
  filter: MistakeFilter;
  onFilterChange: (f: MistakeFilter) => void;
  onEdit: (m: IeltsMistake) => void;
  onDelete: (m: IeltsMistake) => Promise<void>;
  onRedo: (m: IeltsMistake) => void;
}) {
  const { t, category: categoryName, errorText } = useMistakesT();
  const [limit, setLimit] = useState(PAGE);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = filter.query.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (filter.skill !== "all" && m.skill !== filter.skill) return false;
      if (filter.category !== "all" && m.category !== filter.category) return false;
      if (!q) return true;
      return [m.note, m.fix, m.targetWord, formatMistakeWhere(m)].some((s) => s.toLowerCase().includes(q));
    });
  }, [mistakes, filter]);

  const set = (patch: Partial<MistakeFilter>) => {
    setLimit(PAGE);
    onFilterChange({ ...filter, ...patch });
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <div className="flex flex-col gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">
            {t("listTitle")} <span className="font-normal text-zinc-400">({filtered.length}/{mistakes.length})</span>
          </h2>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select
            className={`${inputClass} sm:w-36`}
            value={filter.skill}
            onChange={(e) => set({ skill: e.target.value as MistakeFilter["skill"] })}
            aria-label={t("skillLabel")}
          >
            <option value="all">{t("allSkills")}</option>
            {IELTS_MISTAKE_SKILLS.map((s) => (
              <option key={s} value={s}>
                {IELTS_MISTAKE_SKILL_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            className={`${inputClass} sm:w-56`}
            value={filter.category}
            onChange={(e) => set({ category: e.target.value as MistakeFilter["category"] })}
            aria-label={t("categoryLabel")}
          >
            <option value="all">{t("allCategories")}</option>
            {IELTS_MISTAKE_CATEGORIES.map((c) => {
              const n = ruleNumber(c);
              return (
                <option key={c} value={c}>
                  {n != null ? `#${n} ` : ""}
                  {categoryName(c)}
                </option>
              );
            })}
          </select>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
            <input
              type="search"
              className={`${inputClass} pl-9`}
              value={filter.query}
              onChange={(e) => set({ query: e.target.value })}
              placeholder={t("searchPlaceholder")}
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-zinc-500">{t("noMatches")}</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {filtered.slice(0, limit).map((m) => (
            <li key={m.id} className="group px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <CategoryChip category={m.category} />
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{formatMistakeWhere(m)}</span>
                <span className="ml-auto flex items-center gap-1">
                  <RedoBadge m={m} now={now} />
                </span>
              </div>
              {m.note ? (
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">{m.note}</p>
              ) : null}
              {m.fix ? (
                <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                  <span className="font-semibold text-rose-700 dark:text-rose-300">{t("nextTime")}</span>
                  {m.fix}
                </p>
              ) : null}
              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                {m.redoDueAt || m.redoStage >= REDO_DONE_STAGE ? (
                  m.setId && m.testId && m.questionNumbers.length ? (
                    <button type="button" className={btnGhost} onClick={() => onRedo(m)}>
                      <RotateCcw className="h-3 w-3" aria-hidden /> {t("redoNow")}
                    </button>
                  ) : null
                ) : null}
                <button type="button" className={btnGhost} onClick={() => onEdit(m)}>
                  <Pencil className="h-3 w-3" aria-hidden /> {t("edit")}
                </button>
                {confirmId === m.id ? (
                  <>
                    <button
                      type="button"
                      className={`${btnGhost} text-red-600 dark:text-red-400`}
                      onClick={() => {
                        setConfirmId(null);
                        void onDelete(m).catch((e) =>
                          toast.error(errorText(e, "deleteFailed")),
                        );
                      }}
                    >
                      {t("confirmDelete")}
                    </button>
                    <button type="button" className={btnGhost} onClick={() => setConfirmId(null)}>
                      {t("cancelDelete")}
                    </button>
                  </>
                ) : (
                  <button type="button" className={btnGhost} onClick={() => setConfirmId(m.id)}>
                    <Trash2 className="h-3 w-3" aria-hidden /> {t("delete")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > limit ? (
        <div className="border-t border-zinc-100 p-3 text-center dark:border-zinc-800">
          <button type="button" className={btnGhost} onClick={() => setLimit((l) => l + PAGE)}>
            {t("showMore", { n: Math.min(PAGE, filtered.length - limit) })}
          </button>
        </div>
      ) : null}
    </section>
  );
}
