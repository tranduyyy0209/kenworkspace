"use client";

import type { ReactNode } from "react";
import { IeltsQuestionIntro } from "@/components/ielts/IeltsQuestionIntro";

export function QuestionBlockHeading({
    startQ,
    endQ,
    instruction,
    instructionSub,
    title,
    segmentIdPrefix = "q",
    instructionsClassName,
    children,
    className = "",
}: {
    startQ: number;
    endQ: number;
    instruction?: string;
    instructionSub?: string;
    title?: string;
    segmentIdPrefix?: string;
    instructionsClassName?: string;
    children?: ReactNode;
    className?: string;
}) {
    return (
        <div className={className}>
            <IeltsQuestionIntro
                qStart={startQ}
                qEnd={endQ}
                instruction={instruction}
                instructionSub={instructionSub}
                title={title}
                segmentIdPrefix={segmentIdPrefix}
                instructionsClassName={instructionsClassName}
            />
            {children ? <div className="mt-2">{children}</div> : null}
        </div>
    );
}
