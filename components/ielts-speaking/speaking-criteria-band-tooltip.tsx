"use client";

import type { ReactNode } from "react";
import {
  formatIeltsBand,
  type SpeakingCriteriaBandAverages,
} from "@/lib/ielts-speaking-feedback";
import type { TranslationKey } from "@/lib/i18n";
import { useI18n } from "@/components/i18n-provider";

const CRITERION_ROWS: {
  key: keyof SpeakingCriteriaBandAverages;
  labelKey: TranslationKey;
}[] = [
  { key: "fluency_coherence", labelKey: "speakingFeedbackCriterionFC" },
  { key: "lexical_resource", labelKey: "speakingFeedbackCriterionLR" },
  { key: "grammatical_range", labelKey: "speakingFeedbackCriterionGRA" },
  { key: "pronunciation", labelKey: "speakingFeedbackCriterionPron" },
];

export function SpeakingCriteriaBandTooltip({
  criteria,
  children,
  className,
  as: Tag = "span",
}: {
  criteria: SpeakingCriteriaBandAverages | null | undefined;
  children: ReactNode;
  className?: string;
  as?: "span" | "div";
}) {
  const { t } = useI18n();

  if (!criteria) {
    return <Tag className={className}>{children}</Tag>;
  }

  return (
    <Tag
      className={`group/crit relative cursor-help ${className ?? ""}`}
      tabIndex={0}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-[calc(100%+0.35rem)] left-1/2 z-[80] w-max min-w-[11rem] -translate-x-1/2 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-left opacity-0 shadow-lg transition-opacity duration-150 group-hover/crit:opacity-100 group-focus-within/crit:opacity-100 dark:border-zinc-600 dark:bg-zinc-900"
      >
        <span className="flex flex-col gap-0.5">
          {CRITERION_ROWS.map((row) => (
            <span
              key={row.key}
              className="flex items-baseline justify-between gap-3 text-[11px] leading-snug"
            >
              <span className="max-w-[9rem] truncate text-zinc-500 dark:text-zinc-400">
                {t(row.labelKey)}
              </span>
              <span className="shrink-0 font-mono font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {formatIeltsBand(criteria[row.key])}
              </span>
            </span>
          ))}
        </span>
      </span>
    </Tag>
  );
}
