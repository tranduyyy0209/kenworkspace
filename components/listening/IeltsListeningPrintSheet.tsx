"use client";

import { Part1Content } from "@/app/listening/[setId]/[testId]/components/Part1Content";
import { Part2Content } from "@/app/listening/[setId]/[testId]/components/Part2Content";
import { Part3Content } from "@/app/listening/[setId]/[testId]/components/Part3Content";
import { Part4Content } from "@/app/listening/[setId]/[testId]/components/Part4Content";
import type { PartContentMap } from "@/lib/listening-part-content";

type Props = {
    examLabel: string;
    testLabel: string;
    setId: string;
    partContent: PartContentMap;
    answers: Record<number, string>;
    submitted: boolean;
    isCorrect: (qNum: number) => boolean | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    getChooseTwoSelection: (primaryQ: number, secondaryQ?: number) => string[];
    partSubtitle: (part: 1 | 2 | 3 | 4) => string;
};

export function IeltsListeningPrintSheet({
    examLabel,
    testLabel,
    setId,
    partContent,
    answers,
    submitted,
    isCorrect,
    getCorrectAnswerText,
    getChooseTwoSelection,
    partSubtitle,
}: Props) {
    const noop = () => {};

    const partProps = {
        answers,
        updateAnswer: noop,
        isCorrect,
        submitted,
        segmentIdPrefix: "print",
        getCorrectAnswerText,
        pdfMode: true,
    };

    return (
        <div className="ielts-exam-print-sheet bg-white text-zinc-900">
            <header className="ielts-exam-print-cover border-b border-zinc-300 pb-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-zinc-500">
                    IELTS Academic Listening
                </p>
                <h1 className="mt-1 text-xl font-bold text-zinc-900">
                    {examLabel} — {testLabel}
                </h1>
                <p className="mt-1 text-sm text-zinc-600">Questions 1–40</p>
            </header>

            {([1, 2, 3, 4] as const).map((part) => (
                <section key={part} className="ielts-exam-print-part">
                    <div className="ielts-exam-print-part-head">
                        <h2 className="text-base font-bold uppercase tracking-wide text-zinc-900">
                            Part {part}
                        </h2>
                        <p className="text-sm font-semibold text-zinc-700">
                            {partSubtitle(part)}
                        </p>
                    </div>
                    <div className="ielts-listening-print-body space-y-4">
                        {part === 1 && partContent.part1 ? (
                            <Part1Content
                                {...partProps}
                                setId={setId}
                                segmentIdPrefix={`print-p1`}
                                content={partContent.part1}
                            />
                        ) : null}
                        {part === 2 && partContent.part2 ? (
                            <Part2Content
                                {...partProps}
                                setId={setId}
                                segmentIdPrefix={`print-p2`}
                                getChooseTwoSelection={getChooseTwoSelection}
                                toggleChooseTwo={noop}
                                content={partContent.part2}
                            />
                        ) : null}
                        {part === 3 && partContent.part3 ? (
                            <Part3Content
                                {...partProps}
                                setId={setId}
                                segmentIdPrefix={`print-p3`}
                                getChooseTwoSelection={getChooseTwoSelection}
                                toggleChooseTwo={noop}
                                content={partContent.part3}
                            />
                        ) : null}
                        {part === 4 && partContent.part4 ? (
                            <Part4Content
                                {...partProps}
                                setId={setId}
                                segmentIdPrefix={`print-p4`}
                                content={partContent.part4}
                            />
                        ) : null}
                    </div>
                </section>
            ))}
        </div>
    );
}
