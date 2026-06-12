"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  ExplanationDisplayVariant,
  ExplanationFetchParams,
  ParsedExplanation,
} from "@/lib/ielts-explanation/types";
import { useQuestionExplanation } from "@/lib/ielts-explanation/use-question-explanation";
import { ExplanationButton } from "./ExplanationButton";
import { ExplanationCard } from "./ExplanationCard";
import { ExplanationDrawer } from "./ExplanationDrawer";

type QuestionExplanationProps = {
  params?: ExplanationFetchParams | null;
  preloadedExplanation?: ParsedExplanation | null;
  questionNumber?: number;
  correctAnswer?: string;
  showWhenIncorrectOnly?: boolean;
  isCorrect?: boolean | null;
  submitted?: boolean;
  variant?: ExplanationDisplayVariant;
  onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
  reviewedStoragePrefix?: string;
  initialOpen?: boolean;
};

export function QuestionExplanation({
  params = null,
  preloadedExplanation = null,
  questionNumber,
  correctAnswer,
  showWhenIncorrectOnly = true,
  isCorrect = null,
  submitted = false,
  variant = "card",
  onJumpToEvidence,
  reviewedStoragePrefix,
  initialOpen = false,
}: QuestionExplanationProps) {
  const [visible, setVisible] = useState(initialOpen);
  const [isMobile, setIsMobile] = useState(false);

  const hasSource = Boolean(preloadedExplanation) || Boolean(params);
  const enabled =
    hasSource &&
    submitted &&
    (!showWhenIncorrectOnly || isCorrect === false);

  const usePreloaded = Boolean(preloadedExplanation);
  const { state, fetchExplanation } = useQuestionExplanation({
    params: enabled && !usePreloaded ? params : null,
    enabled: enabled && !usePreloaded,
  });

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const qNum = questionNumber ?? params?.questionNumber ?? preloadedExplanation?.questionNumber;

  const reviewedKey = useMemo(() => {
    if (!reviewedStoragePrefix || !qNum) return undefined;
    return `${reviewedStoragePrefix}:q${qNum}`;
  }, [qNum, reviewedStoragePrefix]);

  useEffect(() => {
    if (initialOpen) {
      setVisible(true);
      if (!usePreloaded) void fetchExplanation();
    }
  }, [initialOpen, usePreloaded, fetchExplanation]);

  if (!enabled) return null;

  const useDrawer = variant === "drawer" || isMobile;
  const loading = !usePreloaded && state.status === "loading";
  const error = !usePreloaded && state.status === "error" ? state.message : null;
  const retryable = !usePreloaded && state.status === "error" ? state.retryable : false;
  const data =
    preloadedExplanation ??
    (state.status === "success" ? state.data : undefined);

  const handleToggle = () => {
    if (visible && data) {
      setVisible(false);
      return;
    }
    setVisible(true);
    if (!usePreloaded) void fetchExplanation();
  };

  return (
    <div className="ielts-question-explanation mt-1.5">
      <ExplanationButton
        onClick={handleToggle}
        loading={loading && visible}
        expanded={visible && Boolean(data)}
      />

      {visible && !useDrawer ? (
        <ExplanationCard
          data={data ?? { raw: "" }}
          fallbackAnswer={correctAnswer}
          loading={loading}
          error={error}
          retryable={retryable}
          onRetry={() => void fetchExplanation(true)}
          onJumpToEvidence={onJumpToEvidence}
          reviewedKey={reviewedKey}
        />
      ) : null}

      {useDrawer ? (
        <ExplanationDrawer
          open={visible}
          onClose={() => setVisible(false)}
          data={data}
          fallbackAnswer={correctAnswer}
          loading={loading}
          error={error}
          retryable={retryable}
          onRetry={() => void fetchExplanation(true)}
          onJumpToEvidence={onJumpToEvidence}
          reviewedKey={reviewedKey}
        />
      ) : null}
    </div>
  );
}

export { QuestionExplanation as ReadingQuestionExplanation };
