"use client";

import { useEffect, useRef } from "react";
import { classifyWritingTask1Type } from "@/lib/writing-hub-metadata";
import type { Task1RenderableChartType } from "@/lib/writing-task1-chart/types";
import {
  updateWritingPrompt,
  type WritingPrompt,
} from "@/lib/writing-custom-storage";

const RENDERABLE: Task1RenderableChartType[] = [
  "line",
  "bar",
  "pie",
  "table",
  "map",
  "process",
];

function chartTypeForPrompt(promptText: string): Task1RenderableChartType {
  const detected = classifyWritingTask1Type(promptText);
  if (RENDERABLE.includes(detected as Task1RenderableChartType)) {
    return detected as Task1RenderableChartType;
  }
  return "line";
}

/** Backfill Task 1 diagrams for prompts saved without imageUrl. */
export function useAutoRenderTask1Diagrams(
  topicId: string,
  prompts: WritingPrompt[],
  locale: "en" | "vi",
  onUpdated: () => void | Promise<void>,
) {
  const inFlightRef = useRef<Set<string>>(new Set());
  const failedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const missing = prompts.filter(
      (p) =>
        p.task === 1 &&
        !p.imageUrl &&
        !inFlightRef.current.has(p.id) &&
        !failedRef.current.has(p.id),
    );
    if (!missing.length) return;

    let cancelled = false;

    void (async () => {
      for (const prompt of missing) {
        if (cancelled) return;
        inFlightRef.current.add(prompt.id);
        try {
          const res = await fetch("/api/ielts-writing/task1-visual", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              promptText: prompt.promptText,
              chartType: chartTypeForPrompt(prompt.promptText),
              locale,
            }),
          });
          const data = (await res.json()) as { imageUrl?: string };
          if (data.imageUrl) {
            await updateWritingPrompt(topicId, prompt.id, {
              imageUrl: data.imageUrl,
            });
          }
        } catch {
          failedRef.current.add(prompt.id);
        } finally {
          inFlightRef.current.delete(prompt.id);
        }
      }
      if (!cancelled) await onUpdated();
    })();

    return () => {
      cancelled = true;
    };
  }, [topicId, prompts, locale, onUpdated]);
}
