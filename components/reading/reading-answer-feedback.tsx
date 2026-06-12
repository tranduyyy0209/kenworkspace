"use client";

import { tickClass } from "@/components/ielts";

export function ReadingAnswerFeedback({
    correct,
    correctText,
}: {
    correct: boolean | null;
    correctText?: string | null;
}) {
    if (correct === null) return null;
    return (
        <span className="ielts-reading-answer-feedback">
            <span className={`text-base font-medium ${tickClass(correct)}`}>
                {correct ? "✓" : "✗"}
            </span>
            {correct === false && correctText ? (
                <span className="text-base font-medium text-rose-600 dark:text-rose-400">
                    {" "}
                    Correct: {correctText}
                </span>
            ) : null}
        </span>
    );
}
