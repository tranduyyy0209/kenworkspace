"use client";

import { useCallback, useState } from "react";
import type { WritingFeedbackResult } from "@/lib/ielts-writing-feedback";
import {
  minWordsForWritingFeedback,
  writingFeedbackWordCount,
} from "@/lib/ielts-writing-feedback";

type FeedbackState = {
  feedback: WritingFeedbackResult;
  imageFallback?: boolean;
  uniformBands?: boolean;
};

export function useWritingFeedback(locale: "en" | "vi") {
  const [task1, setTask1] = useState<FeedbackState | null>(null);
  const [task2, setTask2] = useState<FeedbackState | null>(null);
  const [loadingTask, setLoadingTask] = useState<1 | 2 | null>(null);
  const [errorTask, setErrorTask] = useState<{
    task: 1 | 2;
    message: string;
  } | null>(null);

  const requestFeedback = useCallback(
    async (params: {
      task: 1 | 2;
      prompt: string;
      imageUrl: string | null;
      essayHtml: string;
    }) => {
      const { task, prompt, imageUrl, essayHtml } = params;
      const words = writingFeedbackWordCount(essayHtml);
      const minWords = minWordsForWritingFeedback(task);
      if (words < minWords) {
        setErrorTask({ task, message: "too_short" });
        return;
      }

      setLoadingTask(task);
      setErrorTask(null);
      if (task === 1) setTask1(null);
      else setTask2(null);

      try {
        const res = await fetch("/api/ielts-writing-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            task,
            prompt,
            imageUrl: task === 1 ? imageUrl : undefined,
            essayHtml,
            locale,
          }),
        });

        const data = (await res.json()) as {
          error?: string;
          wordCount?: number;
          minWords?: number;
          feedback?: WritingFeedbackResult;
          imageFallback?: boolean;
          uniformBands?: boolean;
        };

        if (!res.ok) {
          if (data.error === "essay_too_short") {
            setErrorTask({ task, message: "too_short" });
            return;
          }
          setErrorTask({ task, message: data.error ?? "unknown" });
          return;
        }

        if (!data.feedback) {
          setErrorTask({ task, message: "unknown" });
          return;
        }

        const state: FeedbackState = {
          feedback: data.feedback,
          imageFallback: data.imageFallback,
          uniformBands: data.uniformBands,
        };
        if (task === 1) setTask1(state);
        else setTask2(state);
      } catch {
        setErrorTask({ task, message: "network" });
      } finally {
        setLoadingTask(null);
      }
    },
    [locale],
  );

  return {
    task1Feedback: task1,
    task2Feedback: task2,
    loadingTask,
    errorTask,
    requestFeedback,
    clearTask1: () => setTask1(null),
    clearTask2: () => setTask2(null),
    clearError: () => setErrorTask(null),
  };
}
