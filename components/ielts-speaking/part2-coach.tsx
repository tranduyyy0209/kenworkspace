"use client";

import { CheckCircle2, Circle } from "lucide-react";
import { useState } from "react";
import type { TranslationKey } from "@/lib/i18n";

const CHECKLIST_KEYS: TranslationKey[] = [
  "speakingPart2CoachWho",
  "speakingPart2CoachWhat",
  "speakingPart2CoachWhere",
  "speakingPart2CoachWhen",
  "speakingPart2CoachWhy",
  "speakingPart2CoachHow",
];

export function Part2Coach({
  t,
  bulletPoints,
}: {
  t: (key: TranslationKey) => string;
  bulletPoints: string[];
}) {
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/80 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
        {t("speakingPart2CoachTitle")}
      </p>
      <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-200/80">
        {t("speakingPart2CoachHint")}
      </p>

      <p className="mt-3 text-xs font-medium uppercase tracking-wide text-amber-800 dark:text-amber-300">
        {t("speakingPart2CoachStructure")}
      </p>
      <ul className="mt-2 space-y-1.5">
        {CHECKLIST_KEYS.map((key, i) => {
          const on = checked[i];
          return (
            <li key={key}>
              <button
                type="button"
                onClick={() =>
                  setChecked((prev) => ({ ...prev, [i]: !prev[i] }))
                }
                className="flex w-full items-start gap-2 rounded-lg px-1 py-0.5 text-left text-sm text-amber-950 hover:bg-amber-100/60 dark:text-amber-100 dark:hover:bg-amber-900/30"
              >
                {on ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                ) : (
                  <Circle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                )}
                <span className={on ? "line-through opacity-70" : ""}>
                  {t(key)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {bulletPoints.length > 0 ? (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-wide text-amber-800 dark:text-amber-300">
            {t("speakingPart2CoachCueBullets")}
          </p>
          <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-amber-950 dark:text-amber-100">
            {bulletPoints.map((p, i) => (
              <li key={i} className="break-words">
                {p}
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </div>
  );
}
