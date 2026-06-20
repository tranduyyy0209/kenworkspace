"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/components/i18n-provider";
import { tickClass, ieltsCorrectAnswerHintClass, ieltsLinkClass } from "@/components/ielts";
import { ExplanationCard } from "@/components/ielts/explanation/ExplanationCard";
import { QuestionExplanation } from "@/components/ielts/explanation";
import { IeltsQuestionTutorChat } from "@/components/ielts/IeltsQuestionTutorChat";
import { useIeltsQuestionTutorAvailable } from "@/components/ielts/IeltsQuestionTutorProvider";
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
    hideCorrectLine = false,
    compact = false,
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
    hideCorrectLine?: boolean;
    compact?: boolean;
}) {
    const [open, setOpen] = useState(initialOpen);
    const containerRef = useRef<HTMLDivElement>(null);
    const { t } = useI18n();
    const tutorAvailable = useIeltsQuestionTutorAvailable();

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

    if (correct === null || !submitted) return null;

    const isWrong = correct === false;
    const hasPreloaded = Boolean(
        preloadedExplanation?.evidenceText?.trim() ||
            preloadedExplanation?.passageExplanation?.trim() ||
            preloadedExplanation?.answerExplanation?.trim() ||
            preloadedExplanation?.reasonForCorrectness?.trim() ||
            preloadedExplanation?.whyOthersWrong?.trim() ||
            preloadedExplanation?.raw?.trim(),
    );
    const canExplainWithCard = isWrong && showExplanation && hasPreloaded;
    const canExplainWithFetch =
        isWrong && showExplanation && !hasPreloaded && Boolean(explanationParams);
    const showTutor = tutorAvailable && questionNumber != null;
    const tutorCompact = compact || correct === true;

    if (!isWrong && !showTutor) return null;
    if (isWrong && compact && !canExplainWithCard && !canExplainWithFetch && !showTutor) {
        return null;
    }

    const evidenceQuotes = preloadedExplanation?.evidenceText?.trim()
        ? [preloadedExplanation.evidenceText.trim()]
        : preloadedExplanation?.passageExplanation?.trim()
          ? [preloadedExplanation.passageExplanation.trim()]
          : [];

    const canSeek = questionNumber != null && Boolean(onJumpToEvidence);

    const handleAnswerClick = () => {
        if (canExplainWithCard) {
            const next = !open;
            setOpen(next);
        }
        if (canSeek && onJumpToEvidence) {
            onJumpToEvidence(evidenceQuotes, questionNumber);
        }
    };

    const reviewedKey =
        reviewedStoragePrefix && questionNumber
            ? `${reviewedStoragePrefix}:q${questionNumber}`
            : undefined;

    const showWrongAnswerLine = isWrong && Boolean(correctText);
    const answerLineClickable = (canExplainWithCard && hasPreloaded) || canSeek;
    const tutorInlineWithWrong = showTutor && isWrong && !hideCorrectLine && !compact;

    return (
        <div
            ref={containerRef}
            className={`ielts-reading-answer-feedback w-full min-w-0 ${compact || correct === true ? "space-y-0.5" : "space-y-1"}`}
        >
            {isWrong && !hideCorrectLine && !compact ? (
                <div className="flex w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span className={`text-base font-medium ${tickClass(correct)}`}>
                        ✗
                    </span>
                    {showWrongAnswerLine ? (
                        answerLineClickable ? (
                            <button
                                type="button"
                                onClick={handleAnswerClick}
                                className="cursor-pointer rounded-md text-left text-base font-medium text-zinc-600 underline decoration-dotted underline-offset-2 transition hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                                aria-expanded={canExplainWithCard ? open : undefined}
                            >
                                {t("ieltsAnswerCorrectPrefix")}{" "}
                                <span className={ieltsCorrectAnswerHintClass}>
                                    {correctText}
                                </span>
                            </button>
                        ) : (
                            <span className="text-base font-medium text-zinc-600 dark:text-zinc-400">
                                {t("ieltsAnswerCorrectPrefix")}{" "}
                                <span className={ieltsCorrectAnswerHintClass}>
                                    {correctText}
                                </span>
                            </span>
                        )
                    ) : null}
                    {tutorInlineWithWrong ? (
                        <IeltsQuestionTutorChat
                            questionNumber={questionNumber!}
                            isCorrect={correct}
                            explanation={preloadedExplanation}
                            fallbackAnswer={correctText ?? null}
                            compact={tutorCompact}
                            inline
                        />
                    ) : null}
                </div>
            ) : null}

            {isWrong && compact && canExplainWithCard && !open ? (
                <button
                    type="button"
                    onClick={handleAnswerClick}
                    className={ieltsLinkClass}
                >
                    {t("ieltsExplanationBtn")}
                </button>
            ) : null}

            {isWrong && compact && canExplainWithCard && open ? (
                <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className={ieltsLinkClass}
                >
                    {t("close")}
                </button>
            ) : null}

            {isWrong && canExplainWithCard && open ? (
                <ExplanationCard
                    data={preloadedExplanation!}
                    fallbackAnswer={correctText ?? undefined}
                    onJumpToEvidence={onJumpToEvidence}
                    onClose={() => setOpen(false)}
                    reviewedKey={reviewedKey}
                />
            ) : null}

            {canExplainWithFetch ? (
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

            {showTutor && !tutorInlineWithWrong ? (
                <IeltsQuestionTutorChat
                    questionNumber={questionNumber}
                    isCorrect={correct}
                    explanation={preloadedExplanation}
                    fallbackAnswer={correctText ?? null}
                    compact={tutorCompact}
                />
            ) : null}
        </div>
    );
}
