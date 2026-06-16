"use client";

import type { TranslationKey } from "@/lib/i18n";

export type WritingPracticeMode = "free" | "guide";

export function WritingPracticeModeTabs({
  mode,
  task,
  onModeChange,
  t,
  ariaLabel,
}: {
  mode: WritingPracticeMode;
  task: 1 | 2;
  onModeChange: (mode: WritingPracticeMode) => void;
  t: (key: TranslationKey) => string;
  ariaLabel: string;
}) {
  const guidedLabel =
    task === 1 ? t("writingTabGuided") : t("writingTabGuidedT2");

  return (
    <div
      className="inline-flex shrink-0 rounded-lg border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-700 dark:bg-zinc-800"
      role="tablist"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === "free"}
        onClick={() => onModeChange("free")}
        className={`rounded-md px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
          mode === "free"
            ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
            : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        }`}
      >
        {t("writingTabFreeWrite")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "guide"}
        onClick={() => onModeChange("guide")}
        className={`rounded-md px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
          mode === "guide"
            ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
            : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        }`}
      >
        {guidedLabel}
      </button>
    </div>
  );
}
