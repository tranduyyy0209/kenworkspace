"use client";

import { useCallback, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import type { Task2GuideRequest } from "@/lib/writing-task2-guide-section-feedback";
import type { Task2GuideSectionFeedback } from "@/lib/writing-task2-guide-section-feedback";
import type { Task2GuideIdeasSuggestion } from "@/lib/writing-task2-guide-section-feedback";

type SectionAction =
  | "check_section"
  | "improve_vocab"
  | "improve_grammar"
  | "make_natural";

export function useTask2GuideAi(locale: "en" | "vi") {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const callGuide = useCallback(
    async (
      payload: Omit<Task2GuideRequest, "locale">,
    ): Promise<
      | { ok: true; feedback: Task2GuideSectionFeedback }
      | { ok: true; ideas: Task2GuideIdeasSuggestion }
      | { ok: false }
    > => {
      setLoading(true);
      setError(null);
      try {
        const res = await authFetch("/api/ielts-writing-guide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, locale }),
        });
        const data = (await res.json()) as
          | { ok: true; feedback?: Task2GuideSectionFeedback; ideas?: Task2GuideIdeasSuggestion }
          | { error?: string };
        if (!res.ok || !("ok" in data) || !data.ok) {
          setError(
            data && "error" in data && data.error
              ? String(data.error)
              : "request_failed",
          );
          return { ok: false };
        }
        if (data.ideas) return { ok: true, ideas: data.ideas };
        if (data.feedback) return { ok: true, feedback: data.feedback };
        return { ok: false };
      } catch {
        setError("network");
        return { ok: false };
      } finally {
        setLoading(false);
      }
    },
    [locale],
  );

  return { loading, error, callGuide, clearError: () => setError(null) };
}

export type { SectionAction, Task2GuideSectionFeedback, Task2GuideIdeasSuggestion };
