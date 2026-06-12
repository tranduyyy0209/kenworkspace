"use client";

import { useEffect, useRef, useState } from "react";
import { tickClass } from "@/components/ielts";
import { ExplanationCard } from "@/components/ielts/explanation/ExplanationCard";
import { QuestionExplanation } from "@/components/ielts/explanation";
import type { ExplanationFetchParams, ParsedExplanation } from "@/lib/ielts-explanation/types";

export function ReadingAnswerFeedback({
    correct,
    correctText,
    submitted = true,
    explanationParams = null,
    preloadedExplanation = null,
    questionNumber,
    showExplanation = false,
    onJumpToEvidence,
    reviewedStoragePrefix,
    initialOpen = false,
}: {
    correct: boolean | null;
    correctText?: string | null;
    submitted?: boolean;
    explanationParams?: ExplanationFetchParams | null;
    preloadedExplanation?: ParsedExplanation | null;
    questionNumber?: number;
    showExplanation?: boolean;
    onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
    reviewedStoragePrefix?: string;
    initialOpen?: boolean;
}) {
    const [open, setOpen] = useState(initialOpen);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (initialOpen) setOpen(true);
    }, [initialOpen]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (event: MouseEvent) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (containerRef.current?.contains(target)) return;
            setOpen(false);
        };
        document.addEventListener("mousedown", onPointerDown);
        return () => document.removeEventListener("mousedown", onPointerDown);
    }, [open]);

    if (correct === null) return null;

    const hasPreloaded = Boolean(preloadedExplanation?.evidenceText?.trim());
    const canExplain =
        showExplanation &&
        submitted &&
        correct === false &&
        (hasPreloaded || Boolean(explanationParams));

    const evidenceQuotes = preloadedExplanation?.evidenceText?.trim()
        ? [preloadedExplanation.evidenceText.trim()]
        : preloadedExplanation?.passageExplanation?.trim()
          ? [preloadedExplanation.passageExplanation.trim()]
          : [];

    const handleWrongAnswerClick = () => {
        if (!canExplain || !hasPreloaded) return;
        const next = !open;
        setOpen(next);
        if (next && onJumpToEvidence && evidenceQuotes.length > 0) {
            onJumpToEvidence(evidenceQuotes, questionNumber);
        }
    };

    const reviewedKey =
        reviewedStoragePrefix && questionNumber
            ? `${reviewedStoragePrefix}:q${questionNumber}`
            : undefined;

    return (
        <div ref={containerRef} className="ielts-reading-answer-feedback space-y-0">
            <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <span className={`text-base font-medium ${tickClass(correct)}`}>
                    {correct ? "✓" : "✗"}
                </span>
                {correct === false && correctText ? (
                    canExplain && hasPreloaded ? (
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

            {canExplain && hasPreloaded && open ? (
                <ExplanationCard
                    data={preloadedExplanation!}
                    fallbackAnswer={correctText ?? undefined}
                    onJumpToEvidence={onJumpToEvidence}
                    reviewedKey={reviewedKey}
                />
            ) : null}

            {canExplain && !hasPreloaded && explanationParams ? (
                <QuestionExplanation
                    params={explanationParams}
                    questionNumber={questionNumber}
                    correctAnswer={correctText ?? undefined}
                    isCorrect={correct}
                    submitted={submitted}
                    showWhenIncorrectOnly
                    onJumpToEvidence={onJumpToEvidence}
                    reviewedStoragePrefix={reviewedStoragePrefix}
                    initialOpen={initialOpen}
                />
            ) : null}
        </div>
    );
}
