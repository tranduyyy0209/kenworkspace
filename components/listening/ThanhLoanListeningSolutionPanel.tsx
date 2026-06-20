"use client";

import { ExternalLink } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

type Props = {
  html: string;
  sourceUrl: string;
  title?: string;
  part: 1 | 2 | 3 | 4;
};

export function ThanhLoanListeningSolutionPanel({
  html,
  sourceUrl,
  title,
  part,
}: Props) {
  const { t } = useI18n();
  return (
    <div className="thanh-loan-listening-solution -mx-1 min-w-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 dark:border-sky-900/50 dark:bg-sky-950/40">
        <p className="text-xs font-medium text-sky-900 dark:text-sky-100">
          Part {part}
        </p>
        <a
          href={sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-sky-800 hover:underline dark:text-sky-300"
        >
          {t("thanhLoanSolutionOpenSource")}
          <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </div>
      <div
        className="prose prose-sm max-w-none prose-zinc dark:prose-invert prose-headings:text-zinc-900 dark:prose-headings:text-zinc-100 prose-table:text-sm prose-th:bg-zinc-100 prose-th:px-2 prose-th:py-1 prose-td:px-2 prose-td:py-1 dark:prose-th:bg-zinc-800 [&_.tl-youtube-embed]:not-prose"
        dangerouslySetInnerHTML={{ __html: html }}
        aria-label={title ?? t("thanhLoanSolutionPanelAria")}
      />
    </div>
  );
}

