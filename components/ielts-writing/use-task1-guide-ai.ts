"use client";

import { useCallback, useState } from "react";
import { authFetch } from "@/lib/auth-context";
import type { Task1GuideSentenceFeedback } from "@/lib/writing-task1-guide-sentence-feedback";
import type { Task1GuideSentenceRequest } from "@/lib/writing-task1-guide-sentence-feedback";

export function useTask1GuideAi(locale: "en" | "vi") {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkSentence = useCallback(
    async (
      payload: Omit<Task1GuideSentenceRequest, "locale" | "action">,
    ): Promise<
      { ok: true; feedback: Task1GuideSentenceFeedback } | { ok: false }
    > => {
      setLoading(true);
      setError(null);
      try {
        const res = await authFetch("/api/ielts-writing-guide", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...payload,
            action: "check_task1_sentence",
            locale,
          }),
        });
        const data = (await res.json()) as
          | { ok: true; feedback?: Task1GuideSentenceFeedback }
          | { error?: string };
        if (!res.ok || !("ok" in data) || !data.ok || !data.feedback) {
          setError(
            data && "error" in data && data.error
              ? String(data.error)
              : "request_failed",
          );
          return { ok: false };
        }
        return { ok: true, feedback: data.feedback };
      } catch {
        setError("network");
        return { ok: false };
      } finally {
        setLoading(false);
      }
    },
    [locale],
  );

  return { loading, error, checkSentence, clearError: () => setError(null) };
}

export type { Task1GuideSentenceFeedback };
