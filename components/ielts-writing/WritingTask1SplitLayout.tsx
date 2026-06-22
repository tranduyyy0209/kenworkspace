"use client";

import type { ReactNode } from "react";
import { WritingTask1ChartVisual, WRITING_TASK1_CHART_PANEL_CLASS } from "@/components/ielts-writing/WritingTask1ChartVisual";

/** Task 1: prompt + chart/map on the left, answer editor on the right (lg+). */
export function WritingTask1SplitLayout({
  prompt,
  imageUrl,
  imageAlt,
  imageLoading,
  children,
}: {
  prompt: ReactNode;
  imageUrl: string | null;
  imageAlt: string;
  imageLoading?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50">
          {prompt}
        </div>
        {imageUrl ? (
          <WritingTask1ChartVisual
            imageUrl={imageUrl}
            alt={imageAlt}
            className={`${WRITING_TASK1_CHART_PANEL_CLASS} flex-1`}
          />
        ) : imageLoading ? (
          <div className="flex min-h-[320px] items-center justify-center rounded-xl border border-dashed border-zinc-300 bg-zinc-50/80 dark:border-zinc-600 dark:bg-zinc-900/50 sm:min-h-[400px] lg:min-h-[min(70vh,720px)]">
            {imageLoading}
          </div>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}
