"use client";

import { HighlightableSegment } from "@/components/ielts/HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { formatIeltsQuestionRange } from "@/lib/ielts-question-utils";

export type IeltsIntroLine = {
    id: string;
    text: string;
    /** e.g. "Write" — slightly bolder lead-in before option lines. */
    emphasis?: boolean;
};

type Props = {
    qStart: number;
    qEnd: number;
    segmentIdPrefix: string;
    /** Single instruction line (alternative to `lines`). */
    instruction?: string;
    instructionSub?: string;
    lines?: IeltsIntroLine[];
    title?: string;
    /** Extra class on the instructions wrapper (e.g. reading plain style). */
    instructionsClassName?: string;
};

/** YouPass-style compact question block: instruction panel + optional centered title. */
export function IeltsQuestionIntro({
    qStart,
    qEnd,
    segmentIdPrefix,
    instruction,
    instructionSub,
    lines,
    title,
    instructionsClassName = "",
}: Props) {
    const introLines: IeltsIntroLine[] =
        lines ??
        [
            ...(instruction
                ? [{ id: "inst", text: instruction } satisfies IeltsIntroLine]
                : []),
            ...(instructionSub
                ? [
                      {
                          id: "instsub",
                          text: instructionSub,
                          emphasis: true,
                      } satisfies IeltsIntroLine,
                  ]
                : []),
        ];

    return (
        <header className="ielts-qblock-intro">
            <div
                className={`ielts-qblock-instructions ${instructionsClassName}`.trim()}
            >
                <p className="ielts-qblock-range">
                    {formatIeltsQuestionRange(qStart, qEnd)}
                </p>
                {introLines.map(({ id, text, emphasis }) => (
                    <p
                        key={id}
                        className={
                            emphasis
                                ? "ielts-qblock-line ielts-qblock-line-emphasis"
                                : "ielts-qblock-line"
                        }
                    >
                        <HighlightableSegment id={`${segmentIdPrefix}-${id}`}>
                            <IeltsInstructionHighlight text={text} />
                        </HighlightableSegment>
                    </p>
                ))}
            </div>
            {title ? (
                <p className="ielts-qblock-title">
                    <HighlightableSegment id={`${segmentIdPrefix}-title`}>
                        {title}
                    </HighlightableSegment>
                </p>
            ) : null}
        </header>
    );
}
