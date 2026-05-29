"use client";

import { NotesCellParts } from "@/app/listening/[setId]/[testId]/components/shared/NotesCellParts";
import { ReadingBlockIntro } from "@/components/reading/ReadingBlockIntro";
import type { ReadingTableCompletionBlock } from "@/lib/reading-content";
import type { Part1CellPart } from "@/lib/listening-part-content";

function formatCorrectAnswer(ans: string | string[] | undefined): string {
    if (ans == null) return "";
    return Array.isArray(ans) ? ans.join(" / ") : String(ans);
}

type Props = {
    block: ReadingTableCompletionBlock;
    blockIndex: number;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | string[] | undefined;
};

export function ReadingTableRenderer({
    block,
    blockIndex,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
}: Props) {
    const seg = (suffix: string) => `reading-b${blockIndex}-${suffix}`;

    const getCorrect = (qNum: number): string | null => {
        if (!submitted || isCorrect(qNum) !== false || !getCorrectAnswerText) {
            return null;
        }
        const v = getCorrectAnswerText(qNum);
        return v == null ? null : formatCorrectAnswer(v);
    };

    const cellProps = {
        answers,
        updateAnswer,
        isCorrect,
        submitted,
        getCorrectAnswerText: getCorrect,
        defaultWidth: "min-w-[6.5rem]",
        badgeVariant: "badge" as const,
    };

    const [col1, col2, col3, col4] = block.columns;

    return (
        <div className="ielts-reading-table-block space-y-3">
            <ReadingBlockIntro block={block} blockIndex={blockIndex} />
            <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
                <table className="w-full min-w-[640px] border-collapse text-base text-zinc-800 dark:text-zinc-100">
                    <thead>
                        <tr className="border-b border-zinc-300 bg-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/80">
                            {[col1, col2, col3, col4].map((col, i) => (
                                <th
                                    key={col}
                                    className={`px-4 py-2.5 text-left font-semibold dark:border-zinc-700 ${
                                        i < 3
                                            ? "border-r border-zinc-300"
                                            : ""
                                    }`}
                                >
                                    {col}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {block.rows.map((row, ri) => (
                            <tr
                                key={ri}
                                className="border-b border-zinc-200 last:border-b-0 dark:border-zinc-800"
                            >
                                <td className="border-r border-zinc-200 px-4 py-2.5 align-top italic font-medium text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                                    <NotesCellParts
                                        parts={row.stepwells}
                                        segmentIdPrefix={seg(`r${ri}-sw`)}
                                        simpleLineBreaks
                                        {...cellProps}
                                    />
                                </td>
                                <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                                    <NotesCellParts
                                        parts={row.date}
                                        segmentIdPrefix={seg(`r${ri}-date`)}
                                        simpleLineBreaks
                                        {...cellProps}
                                    />
                                </td>
                                <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                                    <NotesCellParts
                                        parts={row.features}
                                        segmentIdPrefix={seg(`r${ri}-feat`)}
                                        simpleLineBreaks
                                        {...cellProps}
                                    />
                                </td>
                                <td className="px-4 py-2.5 align-top">
                                    <NotesCellParts
                                        parts={row.otherNotes}
                                        segmentIdPrefix={seg(`r${ri}-notes`)}
                                        simpleLineBreaks
                                        {...cellProps}
                                    />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
