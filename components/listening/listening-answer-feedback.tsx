"use client";

import { useEffect, useRef, useState } from "react";
import { tickClass } from "@/components/ielts";
import { ExplanationCard } from "@/components/ielts/explanation/ExplanationCard";
import type { ParsedExplanation } from "@/lib/ielts-explanation/types";

export function ListeningAnswerFeedback({
  correct,
  correctText,
  submitted = true,
  preloadedExplanation = null,
  detailedExplanation = null,
  questionNumber,
  showExplanation = false,
  onJumpToEvidence,
  reviewedStoragePrefix,
  initialOpen = false,
}: {
  correct: boolean | null;
  correctText?: string | null;
  submitted?: boolean;
  preloadedExplanation?: ParsedExplanation | null;
  detailedExplanation?: ParsedExplanation | null;
  questionNumber?: number;
  showExplanation?: boolean;
  onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
  reviewedStoragePrefix?: string;
  initialOpen?: boolean;
}) {
  const [open, setOpen] = useState(initialOpen);
  const [showDetail, setShowDetail] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialOpen) setOpen(true);
  }, [initialOpen]);

  useEffect(() => {
    if (!open && !showDetail) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (containerRef.current?.contains(target)) return;
      setOpen(false);
      setShowDetail(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open, showDetail]);

  if (correct === null) return null;

  const hasPreloaded = Boolean(preloadedExplanation?.evidenceText?.trim());
  const hasDetailed = Boolean(
    detailedExplanation &&
      (detailedExplanation.answerExplanation ||
        detailedExplanation.passageExplanation ||
        detailedExplanation.reasonForCorrectness ||
        detailedExplanation.whyOthersWrong ||
        detailedExplanation.raw),
  );
  const canExplain =
    showExplanation &&
    submitted &&
    correct === false &&
    hasPreloaded;

  const evidenceQuotes = preloadedExplanation?.evidenceText?.trim()
    ? [preloadedExplanation.evidenceText.trim()]
    : preloadedExplanation?.passageExplanation?.trim()
      ? [preloadedExplanation.passageExplanation.trim()]
      : [];

  const handleWrongAnswerClick = () => {
    if (!canExplain) return;
    const next = !open;
    setOpen(next);
    setShowDetail(false);
    if (next && onJumpToEvidence && evidenceQuotes.length > 0) {
      onJumpToEvidence(evidenceQuotes, questionNumber);
    }
  };

  const reviewedKey =
    reviewedStoragePrefix && questionNumber
      ? `${reviewedStoragePrefix}:q${questionNumber}`
      : undefined;

  return (
    <div ref={containerRef} className="ielts-listening-answer-feedback space-y-0">
      <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
        <span className={`text-base font-medium ${tickClass(correct)}`}>
          {correct ? "✓" : "✗"}
        </span>
        {correct === false && correctText ? (
          canExplain ? (
            <button
              type="button"
              onClick={handleWrongAnswerClick}
              className="cursor-pointer rounded-md text-left text-base font-medium text-zinc-600 underline decoration-dotted underline-offset-2 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-expanded={open}
            >
              Correct:{" "}
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {correctText}
              </span>
            </button>
          ) : (
            <span className="text-base font-medium text-zinc-600 dark:text-zinc-400">
              Correct:{" "}
              <span className="font-semibold text-zinc-800 dark:text-zinc-200">
                {correctText}
              </span>
            </span>
          )
        ) : null}
      </span>

      {canExplain && open && preloadedExplanation ? (
        <ExplanationCard
          data={preloadedExplanation}
          fallbackAnswer={correctText ?? undefined}
          onJumpToEvidence={onJumpToEvidence}
          reviewedKey={reviewedKey}
        />
      ) : null}

      {canExplain && hasDetailed && open ? (
        <div className="mt-1">
          {!showDetail ? (
            <button
              type="button"
              onClick={() => setShowDetail(true)}
              className="cursor-pointer text-sm font-medium text-sky-700 underline decoration-dotted underline-offset-2 hover:text-sky-900 dark:text-sky-300 dark:hover:text-sky-200"
            >
              Explain more
            </button>
          ) : (
            <ExplanationCard
              data={detailedExplanation!}
              fallbackAnswer={correctText ?? undefined}
              onJumpToEvidence={onJumpToEvidence}
              reviewedKey={reviewedKey ? `${reviewedKey}:detail` : undefined}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}
