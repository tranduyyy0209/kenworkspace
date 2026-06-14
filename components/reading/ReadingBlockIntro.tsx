"use client";

import { HighlightableSegment } from "@/components/ielts/HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { formatIeltsQuestionRange } from "@/lib/ielts-question-utils";
import { useI18n } from "@/components/i18n-provider";
import type { TranslationKey } from "@/lib/i18n";
import { buildReadingBlockIntro } from "@/lib/reading-intro-parse";
import { readingBlockTypeI18nKey } from "@/lib/reading-block-label";
import type { ReadingQuestionBlock } from "@/lib/reading-content";

type Props = {
    block: ReadingQuestionBlock;
    blockIndex: number;
};

/** Cambridge-style instruction header — sticky + question-type pill while scrolling. */
export function ReadingBlockIntro({ block, blockIndex }: Props) {
    const { t } = useI18n();
    const intro = buildReadingBlockIntro(block);
    if (!intro) return null;

    const typeKey = readingBlockTypeI18nKey(block);
    const typeLabel = typeKey ? t(typeKey as TranslationKey) : null;

    const introLines =
        intro.lines ??
        [
            ...(intro.instruction
                ? [{ id: "inst", text: intro.instruction }]
                : []),
            ...(intro.instructionSub
                ? [{ id: "instsub", text: intro.instructionSub, emphasis: true }]
                : []),
        ];

    return (
        <div className="ielts-reading-block-intro-sticky">
            <header className="ielts-qblock-intro ielts-reading-qblock-intro">
                <div className="ielts-qblock-instructions ielts-reading-qblock-instructions">
                    <div className="ielts-qblock-range-row">
                        <p className="ielts-qblock-range">
                            {formatIeltsQuestionRange(intro.qStart, intro.qEnd)}
                        </p>
                        {typeLabel ? (
                            <span className="ielts-qblock-type-pill" title={typeLabel}>
                                {typeLabel}
                            </span>
                        ) : null}
                    </div>
                    {introLines.map(({ id, text, emphasis }) => (
                        <p
                            key={id}
                            className={
                                emphasis
                                    ? "ielts-qblock-line ielts-qblock-line-emphasis"
                                    : "ielts-qblock-line"
                            }
                        >
                            <HighlightableSegment id={`reading-b${blockIndex}-${id}`}>
                                <IeltsInstructionHighlight text={text} />
                            </HighlightableSegment>
                        </p>
                    ))}
                </div>
                {intro.title ? (
                    <p className="ielts-qblock-title">
                        <HighlightableSegment id={`reading-b${blockIndex}-title`}>
                            {intro.title}
                        </HighlightableSegment>
                    </p>
                ) : null}
            </header>
        </div>
    );
}
