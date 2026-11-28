"use client";

import { useRef, type ReactNode } from "react";
import { useResizableColumns } from "@/components/ielts-writing/use-resizable-columns";
import { WritingTask1ChartVisual, WRITING_TASK1_CHART_PANEL_CLASS } from "@/components/ielts-writing/WritingTask1ChartVisual";

/** Task 1: prompt + chart/map on the left, answer editor on the right (lg+). */
export function WritingTask1SplitLayout({
  prompt,
  imageUrl,
  imageAlt,
  imageLoading,
  children,
  resizableKey,
}: {
  prompt: ReactNode;
  imageUrl: string | null;
  imageAlt: string;
  imageLoading?: ReactNode;
  children: ReactNode;
  /** When set, a draggable divider lets the user resize the two columns (saved under this key). */
  resizableKey?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cols = useResizableColumns(rootRef, resizableKey ?? "writing-t1-split", 45, 25, 70);
  return (
    <div
      ref={rootRef}
      style={resizableKey ? cols.style : undefined}
      className={`grid gap-6 lg:items-start ${
        resizableKey
          ? "lg:grid-cols-[minmax(0,var(--split-left))_0.5rem_minmax(0,1fr)] lg:gap-3"
          : "lg:grid-cols-2"
      }`}
    >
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
      {resizableKey ? (
        <div
          role="separator"
          aria-orientation="vertical"
          title="Kéo để đổi độ rộng · nhấp đúp để đặt lại"
          {...cols.dividerProps}
          className="group relative hidden cursor-col-resize touch-none select-none self-stretch rounded-full hover:bg-orange-100 dark:hover:bg-orange-950/40 lg:block"
        >
          <span className="pointer-events-none absolute left-1/2 top-1/2 h-10 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-300 group-hover:bg-orange-400 dark:bg-zinc-600" />
        </div>
      ) : null}
      <div className="flex min-w-0 flex-col">{children}</div>
    </div>
  );
}
