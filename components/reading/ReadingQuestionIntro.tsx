"use client";

import {
    IeltsQuestionIntro,
    type IeltsIntroLine,
} from "@/components/ielts/IeltsQuestionIntro";

export type ReadingIntroLine = IeltsIntroLine;

type Props = {
    qStart: number;
    qEnd: number;
    lines: ReadingIntroLine[];
    title?: string;
    segmentIdPrefix: string;
};

/** @deprecated Use `IeltsQuestionIntro` — kept for reading imports. */
export function ReadingQuestionIntro({
    qStart,
    qEnd,
    lines,
    title,
    segmentIdPrefix,
}: Props) {
    return (
        <IeltsQuestionIntro
            qStart={qStart}
            qEnd={qEnd}
            lines={lines}
            title={title}
            segmentIdPrefix={segmentIdPrefix}
        />
    );
}
