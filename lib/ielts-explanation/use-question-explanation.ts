"use client";

import { useCallback, useRef, useState } from "react";
import type {
  ExplanationApiError,
  ExplanationApiResponse,
  ExplanationFetchParams,
  ParsedExplanation,
  UseQuestionExplanationState,
} from "@/lib/ielts-explanation/types";
import { explanationCacheKey } from "@/lib/ielts-explanation/parse-explanation";

const clientCache = new Map<string, ParsedExplanation>();

type UseQuestionExplanationOptions = {
  params: ExplanationFetchParams | null;
  enabled?: boolean;
};

export function useQuestionExplanation({
  params,
  enabled = true,
}: UseQuestionExplanationOptions) {
  const [state, setState] = useState<UseQuestionExplanationState>({ status: "idle" });
  const inflightKeyRef = useRef<string | null>(null);

  const cacheKey = params
    ? explanationCacheKey({
        testId: params.testId,
        sectionId: params.sectionId,
        partNumber: params.partNumber,
        questionNumberInSection: params.questionNumberInSection,
      })
    : null;

  const fetchExplanation = useCallback(
    async (force = false) => {
      if (!enabled || !params || !cacheKey) return;

      if (!force) {
        const cached = clientCache.get(cacheKey);
        if (cached) {
          setState({ status: "success", data: cached, cached: true });
          return;
        }
      }

      if (inflightKeyRef.current === cacheKey) return;
      inflightKeyRef.current = cacheKey;
      setState({ status: "loading" });

      try {
        const res = await fetch("/api/ielts/explanation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            testId: params.testId,
            sectionId: params.sectionId,
            partNumber: params.partNumber,
            questionNumberInSection: params.questionNumberInSection,
            questionNumber: params.questionNumber,
            nonce: params.nonce,
          }),
        });

        const payload = (await res.json()) as
          | ExplanationApiResponse
          | ExplanationApiError;

        if (!res.ok || !payload.success) {
          const message =
            !payload.success && "error" in payload
              ? payload.error
              : "Could not load explanation.";
          setState({
            status: "error",
            message,
            retryable: !payload.success ? Boolean(payload.retryable) : true,
          });
          return;
        }

        clientCache.set(cacheKey, payload.data);
        setState({
          status: "success",
          data: payload.data,
          cached: Boolean(payload.cached),
        });
      } catch {
        setState({
          status: "error",
          message: "Network error while loading explanation.",
          retryable: true,
        });
      } finally {
        if (inflightKeyRef.current === cacheKey) {
          inflightKeyRef.current = null;
        }
      }
    },
    [cacheKey, enabled, params],
  );

  const reset = useCallback(() => {
    setState({ status: "idle" });
  }, []);

  const clearCache = useCallback(() => {
    if (cacheKey) clientCache.delete(cacheKey);
    reset();
  }, [cacheKey, reset]);

  return {
    state,
    fetchExplanation,
    reset,
    clearCache,
    isOpen: state.status === "success" || state.status === "loading" || state.status === "error",
  };
}

export function clearAllExplanationClientCache() {
  clientCache.clear();
}
