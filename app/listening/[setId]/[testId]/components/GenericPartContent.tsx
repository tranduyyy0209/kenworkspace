"use client";
import { memo } from "react";
import { HighlightableSegment } from "./HighlightContext";
import { QBadge } from "./shared/QBadge";
import { ListeningAnswerFeedback } from "@/components/listening/listening-answer-feedback";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
import { inputClass, listeningSectionCardClass } from "./shared/questionStyles";

type Props = {
    partNumber: 1 | 2 | 3 | 4;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    segmentIdPrefix: string;
    getCorrectAnswerText?: (qNum: number) => string | null;
} & ListeningReviewExplanationProps;

const start = (part: number) => (part - 1) * 10 + 1;

function GenericPartContentInner({
    partNumber,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    segmentIdPrefix,
    getCorrectAnswerText,
    showExplanation,
    getPreloadedExplanation,
    getDetailedExplanation,
    onJumpToEvidence,
    reviewedStoragePrefix,
}: Props) {
    const startQ = start(partNumber);
    return (
        <div className="space-y-3 text-base">
            <p className="text-zinc-600 dark:text-zinc-400">
                <HighlightableSegment id={`${segmentIdPrefix}-inst`}>
                    {`Questions ${startQ}–${startQ + 9}. Answer in the boxes below.`}
                </HighlightableSegment>
            </p>
            <div
                className={`${listeningSectionCardClass} text-base text-zinc-800 dark:text-zinc-100`}
            >
                <ul className="space-y-3">
                    {Array.from({ length: 10 }, (_, i) => {
                        const qNum = startQ + i;
                        const correct = isCorrect(qNum);
                        const correctText =
                            submitted && correct === false && getCorrectAnswerText
                                ? getCorrectAnswerText(qNum)
                                : null;
                        return (
                            <li
                                key={qNum}
                                className="flex flex-col gap-1.5"
                                data-question-number={qNum}
                            >
                                <div className="flex flex-wrap items-center gap-3">
                                    <QBadge qNum={qNum} correct={correct} />
                                    <input
                                        type="text"
                                        value={answers[qNum] ?? ""}
                                        onChange={(e) => updateAnswer(qNum, e.target.value)}
                                        disabled={submitted}
                                        className={inputClass(
                                            correct,
                                            "w-full min-w-[8rem] sm:min-w-[12rem]",
                                        )}
                                    />
                                </div>
                                {submitted && correct !== null ? (
                                    <ListeningAnswerFeedback
                                        correct={correct}
                                        correctText={correctText}
                                        submitted={submitted}
                                        preloadedExplanation={
                                            getPreloadedExplanation?.(qNum) ?? null
                                        }
                                        detailedExplanation={
                                            getDetailedExplanation?.(qNum) ?? null
                                        }
                                        questionNumber={qNum}
                                        showExplanation={showExplanation}
                                        onJumpToEvidence={onJumpToEvidence}
                                        reviewedStoragePrefix={reviewedStoragePrefix}
                                    />
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>
    );
}

export const GenericPartContent = memo(GenericPartContentInner);
