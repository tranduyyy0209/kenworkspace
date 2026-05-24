"use client";

import { HighlightableSegment } from "@/components/ielts";
import { formatReadingQuestionRange } from "@/components/reading/reading-question-utils";

export type ReadingIntroLine = {
    id: string;
    text: string;
    /** e.g. "Write" — slightly bolder lead-in before option lines. */
    emphasis?: boolean;
};

type Props = {
    qStart: number;
    qEnd: number;
    lines: ReadingIntroLine[];
    title?: string;
    segmentIdPrefix: string;
};

/** YouPass-style question block header: blue instruction panel + optional centered title. */
export function ReadingQuestionIntro({
    qStart,
    qEnd,
    lines,
    title,
    segmentIdPrefix,
}: Props) {
    return (
        <header className="ielts-reading-qblock-intro">
            <div className="ielts-reading-qblock-instructions">
                <p className="ielts-reading-qblock-range">
                    {formatReadingQuestionRange(qStart, qEnd)}
                </p>
                {lines.map(({ id, text, emphasis }) => (
                    <p
                        key={id}
                        className={
                            emphasis
                                ? "ielts-reading-qblock-line ielts-reading-qblock-line-emphasis"
                                : "ielts-reading-qblock-line"
                        }
                    >
                        <HighlightableSegment id={`${segmentIdPrefix}-${id}`}>
                            {text}
                        </HighlightableSegment>
                    </p>
                ))}
            </div>
            {title ? (
                <p className="ielts-reading-qblock-title">
                    <HighlightableSegment id={`${segmentIdPrefix}-title`}>
                        {title}
                    </HighlightableSegment>
                </p>
            ) : null}
        </header>
    );
}
