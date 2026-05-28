"use client";

import { IeltsQuestionIntro } from "@/components/ielts/IeltsQuestionIntro";
import { buildReadingBlockIntro } from "@/lib/reading-intro-parse";
import type { ReadingQuestionBlock } from "@/lib/reading-content";

type Props = {
    block: ReadingQuestionBlock;
    blockIndex: number;
};

/** YouPass-style blue instruction panel for a reading question block. */
export function ReadingBlockIntro({ block, blockIndex }: Props) {
    const intro = buildReadingBlockIntro(block);
    if (!intro) return null;

    return (
        <IeltsQuestionIntro
            qStart={intro.qStart}
            qEnd={intro.qEnd}
            lines={intro.lines}
            instruction={intro.instruction}
            instructionSub={intro.instructionSub}
            title={intro.title}
            segmentIdPrefix={`reading-b${blockIndex}`}
        />
    );
}
