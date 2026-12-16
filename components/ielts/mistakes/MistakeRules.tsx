"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { IELTS_MISTAKE_RULES, type IeltsMistakeRuleId } from "@/lib/ielts-mistakes/rules";
import type { IeltsMistake } from "@/lib/ielts-mistakes/types";
import { useMistakesT } from "@/components/ielts/mistakes/mistakes-i18n";

const RECENT_DAYS = 30;

/**
 * The 8 rules, each with how often it was broken. The 3 most-broken rules are
 * highlighted: that is where the next points come from.
 */
export function MistakeRules({
  mistakes,
  now,
  onPickRule,
}: {
  mistakes: IeltsMistake[];
  now: number;
  onPickRule: (id: IeltsMistakeRuleId) => void;
}) {
  const [open, setOpen] = useState(true);
  const { t, rule, ruleGroup } = useMistakesT();

  const { counts, recent, top } = useMemo(() => {
    const counts = new Map<string, number>();
    const recent = new Map<string, number>();
    const since = now - RECENT_DAYS * 24 * 60 * 60 * 1000;
    for (const m of mistakes) {
      counts.set(m.category, (counts.get(m.category) ?? 0) + 1);
      if (m.source !== "import" && Date.parse(m.createdAt) >= since) {
        recent.set(m.category, (recent.get(m.category) ?? 0) + 1);
      }
    }
    const top = new Set(
      IELTS_MISTAKE_RULES.map((r) => r.id)
        .filter((id) => (counts.get(id) ?? 0) > 0)
        .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
        .slice(0, 3),
    );
    return { counts, recent, top };
  }, [mistakes, now]);

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div>
          <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">{t("rulesTitle")}</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{t("rulesIntro")}</p>
        </div>
        <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-400 transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>

      {open ? (
        <ol className="grid gap-2 border-t border-zinc-100 p-3 dark:border-zinc-800 md:grid-cols-2">
          {IELTS_MISTAKE_RULES.map((r, i) => {
            const n = counts.get(r.id) ?? 0;
            const newCount = recent.get(r.id) ?? 0;
            const hot = top.has(r.id);
            const text = rule(r);
            return (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => onPickRule(r.id)}
                  className={`flex h-full w-full cursor-pointer gap-3 rounded-xl border p-3 text-left transition hover:shadow-sm ${
                    hot
                      ? "border-rose-200 bg-rose-50/70 dark:border-rose-500/30 dark:bg-rose-500/10"
                      : "border-zinc-100 bg-zinc-50/60 hover:border-zinc-200 dark:border-zinc-800 dark:bg-zinc-950/40"
                  }`}
                  title={t("rulesPickHint")}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      hot
                        ? "bg-rose-600 text-white dark:bg-rose-500"
                        : "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
                      {ruleGroup(r)}
                    </span>
                    <span className="block text-sm font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
                      {text.title}
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                      {text.detail}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span
                      className={`block text-lg font-bold tabular-nums leading-none ${
                        hot ? "text-rose-600 dark:text-rose-300" : "text-zinc-400"
                      }`}
                    >
                      {n}
                    </span>
                    <span className="block text-[10px] text-zinc-400">{t("rulesTimes")}</span>
                    {newCount > 0 ? (
                      <span className="mt-1 block text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                        {t("rulesRecent", { n: newCount })}
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}
    </section>
  );
}
