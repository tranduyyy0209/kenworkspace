"use client";

import { useState } from "react";
import { authFetch } from "@/lib/auth-context";
import { ImageIcon, Loader2 } from "lucide-react";
import {
  TASK1_CHART_TYPES,
  TASK1_RENDERABLE_CHART_LABELS,
  type Task1RenderableChartType,
} from "@/lib/writing-task1-chart/types";
import type { TranslationKey } from "@/lib/i18n";
import { WritingTask1ChartVisual } from "@/components/ielts-writing/WritingTask1ChartVisual";

const RENDERABLE_TYPES = TASK1_CHART_TYPES.map((id) => ({
  id,
  label: TASK1_RENDERABLE_CHART_LABELS[id],
}));

type Props = {
  promptText: string;
  locale: "en" | "vi";
  chartType: Task1RenderableChartType;
  onChartTypeChange: (type: Task1RenderableChartType) => void;
  imageUrl: string | null;
  onImageUrl: (url: string | null) => void;
  t: (key: TranslationKey) => string;
  compact?: boolean;
};

export function WritingTask1DiagramControls({
  promptText,
  locale,
  chartType,
  onChartTypeChange,
  imageUrl,
  onImageUrl,
  t,
  compact = false,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRender() {
    if (!promptText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch("/api/ielts-writing/task1-visual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          promptText: promptText.trim(),
          chartType,
          locale,
        }),
      });
      const data = (await res.json()) as {
        imageUrl?: string;
        error?: string;
      };
      if (!res.ok || !data.imageUrl) {
        throw new Error(data.error ?? "Failed");
      }
      onImageUrl(data.imageUrl);
    } catch {
      setError(t("writingTask1RenderError"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={compact ? "mt-3 space-y-2" : "space-y-3"}>
      <div className="flex flex-wrap gap-1.5">
        {RENDERABLE_TYPES.map((item) => {
          const active = chartType === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChartTypeChange(item.id)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                active
                  ? "border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-500/50 dark:bg-sky-950/50 dark:text-sky-100"
                  : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleRender()}
          disabled={loading || !promptText.trim()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImageIcon className="h-3.5 w-3.5" />
          )}
          {t("writingTask1RenderDiagram")}
        </button>
        {imageUrl ? (
          <button
            type="button"
            onClick={() => onImageUrl(null)}
            className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs dark:border-zinc-600"
          >
            {t("writingTask1ClearDiagram")}
          </button>
        ) : null}
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {t("writingTask1RenderHint")}
        </span>
      </div>

      {error ? (
        <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : null}

      {imageUrl ? (
        <div className="max-h-52 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-700">
          <WritingTask1ChartVisual
            imageUrl={imageUrl}
            alt={t("writingTask1ImageAlt")}
            className={
              compact
                ? "relative aspect-video w-full overflow-hidden bg-white dark:bg-zinc-950"
                : undefined
            }
          />
        </div>
      ) : null}
    </div>
  );
}
