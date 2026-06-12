"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";
import type { ReadingQuestionResult } from "@/lib/ielts-explanation/map-submit-results";

type ReadingExplanationContextValue = {
  explanations: Record<number, ParsedExplanation>;
  results: Record<number, ReadingQuestionResult>;
  getExplanation: (questionNumber: number) => ParsedExplanation | undefined;
  hasBulkResults: boolean;
};

const ReadingExplanationContext = createContext<ReadingExplanationContextValue>({
  explanations: {},
  results: {},
  getExplanation: () => undefined,
  hasBulkResults: false,
});

export function ReadingExplanationProvider({
  explanations = {},
  results = {},
  children,
}: {
  explanations?: Record<number, ParsedExplanation>;
  results?: Record<number, ReadingQuestionResult>;
  children: ReactNode;
}) {
  const getExplanation = useCallback(
    (questionNumber: number) => explanations[questionNumber],
    [explanations],
  );

  const value = useMemo(
    () => ({
      explanations,
      results,
      getExplanation,
      hasBulkResults: Object.keys(explanations).length > 0,
    }),
    [explanations, results, getExplanation],
  );

  return (
    <ReadingExplanationContext.Provider value={value}>
      {children}
    </ReadingExplanationContext.Provider>
  );
}

export function useReadingExplanation(questionNumber?: number) {
  const ctx = useContext(ReadingExplanationContext);
  return {
    ...ctx,
    explanation:
      questionNumber != null ? ctx.getExplanation(questionNumber) : undefined,
  };
}
