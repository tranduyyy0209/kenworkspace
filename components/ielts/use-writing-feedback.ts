"use client";

import { useCallback, useState } from "react";
import { toast } from "react-toastify";
import { authFetch } from "@/lib/auth-context";
import type { WritingFeedbackResult } from "@/lib/ielts-writing-feedback";
import {
  minWordsForWritingFeedback,
  writingFeedbackWordCount,
} from "@/lib/ielts-writing-feedback";
import { resolveTask1ImageForFeedback } from "@/lib/writing-task1-chart/storage";

type WritingFeedbackState = {
  feedback: WritingFeedbackResult;
  /** Just scored now (not loaded from storage): the page adds it to the band history. */
  fresh?: boolean;
  /** Word count of the essay that was scored. */
  words?: number;
  imageFallback?: boolean;
  uniformBands?: boolean;
};

export function useWritingFeedback(
  locale: "en" | "vi",
  /** An essay was just scored. Runs even if the learner has left the page meanwhile. */
  onScored?: (task: 1 | 2, band: number) => void,
) {
  const [task1, setTask1] = useState<WritingFeedbackState | null>(null);
  const [task2, setTask2] = useState<WritingFeedbackState | null>(null);
  const [loadingTask, setLoadingTask] = useState<1 | 2 | null>(null);
  const [errorTask, setErrorTask] = useState<{
    task: 1 | 2;
    message: string;
  } | null>(null);

  const hydrateTask1 = useCallback((feedback: WritingFeedbackResult | null) => {
    setTask1(feedback ? { feedback } : null);
  }, []);

  const hydrateTask2 = useCallback((feedback: WritingFeedbackResult | null) => {
    setTask2(feedback ? { feedback } : null);
  }, []);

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

      const resolvedImage =
        task === 1 ? await resolveTask1ImageForFeedback(imageUrl) : null;

      try {
        const res = await authFetch("/api/ielts-writing-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            task,
            prompt,
            imageUrl: task === 1 ? resolvedImage : undefined,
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
          mistakesLogged?: number;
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

        const state: WritingFeedbackState = {
          feedback: data.feedback,
          fresh: true,
          words,
          imageFallback: data.imageFallback,
          uniformBands: data.uniformBands,
        };
        if (task === 1) setTask1(state);
        else setTask2(state);
        onScored?.(task, data.feedback.overall_band);
        const n = data.mistakesLogged ?? 0;
        if (n > 0) toast.info(`${n} Writing ${n === 1 ? "mistake" : "mistakes"} to fix in Mistake log tomorrow`);
      } catch {
        setErrorTask({ task, message: "network" });
      } finally {
        setLoadingTask(null);
      }
    },
    [locale, onScored],
  );

  const clearTask1 = useCallback(() => setTask1(null), []);
  const clearTask2 = useCallback(() => setTask2(null), []);
  const clearError = useCallback(() => setErrorTask(null), []);

  return {
    task1Feedback: task1,
    task2Feedback: task2,
    loadingTask,
    errorTask,
    requestFeedback,
    hydrateTask1,
    hydrateTask2,
    clearTask1,
    clearTask2,
    clearError,
  };
}
