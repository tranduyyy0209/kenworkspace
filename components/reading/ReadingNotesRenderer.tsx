"use client";

import { NotesStructuredRenderer } from "@/app/listening/[setId]/[testId]/components/shared/NotesStructuredRenderer";
import { HighlightableSegment, tickClass, inputClass } from "@/components/ielts";
import { ReadingQuestionIntro } from "@/components/reading/ReadingQuestionIntro";
import {
    collectQuestionNumbersFromNotes,
    questionRangeFromNumbers,
} from "@/components/reading/reading-question-utils";
import type { ReadingNotesCompletionBlock } from "@/lib/reading-content";

function formatCorrectAnswer(ans: string | string[] | undefined): string {
    if (ans == null) return "";
    return Array.isArray(ans) ? ans.join(" / ") : String(ans);
}

const readingInputClass = (correct: boolean | null) =>
    inputClass(correct, "min-w-[6.5rem] max-w-full");

type Props = {
    block: ReadingNotesCompletionBlock;
    blockIndex: number;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | string[] | undefined;
};

export function ReadingNotesRenderer({
    block,
    blockIndex,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
}: Props) {
    const seg = (suffix: string, qNum?: number) =>
        `reading-b${blockIndex}${qNum != null ? `-q${qNum}` : ""}-${suffix}`;

    const getCorrect = (qNum: number): string | null => {
        if (!submitted || isCorrect(qNum) !== false || !getCorrectAnswerText) {
            return null;
        }
        const v = getCorrectAnswerText(qNum);
        return v == null ? null : formatCorrectAnswer(v);
    };

    const qRange = questionRangeFromNumbers(
        collectQuestionNumbersFromNotes(block),
    );
    const introLines = [
        { id: "inst", text: block.instruction },
        ...(block.instructionSub
            ? [{ id: "instsub", text: block.instructionSub }]
            : []),
    ];

    return (
        <div className="ielts-reading-notes-block">
            {qRange ? (
                <ReadingQuestionIntro
                    qStart={qRange.start}
                    qEnd={qRange.end}
                    lines={introLines}
                    title={block.title || undefined}
                    segmentIdPrefix={`reading-b${blockIndex}`}
                />
            ) : (
                <>
                    <p className="text-base font-semibold text-zinc-700 dark:text-zinc-300">
                        <HighlightableSegment id={seg("inst")}>
                            {block.instruction}
                        </HighlightableSegment>
                    </p>
                    {block.instructionSub ? (
                        <p className="text-base text-zinc-600 dark:text-zinc-400">
                            <HighlightableSegment id={seg("instsub")}>
                                {block.instructionSub}
                            </HighlightableSegment>
                        </p>
                    ) : null}
                    {block.title ? (
                        <p className="text-base font-semibold text-zinc-800 dark:text-zinc-100">
                            <HighlightableSegment id={seg("title")}>
                                {block.title}
                            </HighlightableSegment>
                        </p>
                    ) : null}
                </>
            )}

            {block.sections && block.sections.length > 0 ? (
                <div className="reading-notes-structured text-base">
                    {block.sections.map((section, sectionIndex) => (
                        <NotesStructuredRenderer
                            key={`${section.sectionTitle ?? "sec"}-${sectionIndex}`}
                            section={section}
                            sectionIndex={sectionIndex}
                            answers={answers}
                            updateAnswer={updateAnswer}
                            isCorrect={isCorrect}
                            submitted={submitted}
                            segmentIdPrefix={`reading-b${blockIndex}`}
                            getCorrectAnswerText={getCorrect}
                            defaultWidth="min-w-[6.5rem]"
                            badgeVariant="badge"
                            isFirstSection={sectionIndex === 0 && !block.title}
                            compactInlineBlank
                        />
                    ))}
                </div>
            ) : (
                <div className="space-y-3 text-base leading-relaxed">
                    {(block.items ?? []).map(({ qNum, prefix, suffix }) => (
                        <div
                            key={qNum}
                            id={`reading-answer-${qNum}`}
                            className="ielts-reading-notes-line flex items-baseline gap-2 pl-1 leading-7"
                        >
                            <span className="min-w-0 flex-1">
                                <HighlightableSegment id={seg("pre", qNum)}>
                                    {prefix}
                                </HighlightableSegment>
                                <input
                                    type="text"
                                    value={answers[qNum] ?? ""}
                                    onChange={(e) =>
                                        updateAnswer(qNum, e.target.value)
                                    }
                                    disabled={submitted}
                                    aria-label={`Answer ${qNum}`}
                                    className={`mx-1 inline align-baseline ${readingInputClass(isCorrect(qNum))}`}
                                />
                                {suffix ? (
                                    <HighlightableSegment id={seg("suf", qNum)}>
                                        {suffix}
                                    </HighlightableSegment>
                                ) : null}
                            </span>
                            {submitted && isCorrect(qNum) !== null ? (
                                <span className="inline-flex shrink-0 flex-wrap items-center gap-1.5">
                                    <span
                                        className={`text-sm font-medium ${tickClass(isCorrect(qNum))}`}
                                    >
                                        {isCorrect(qNum) ? "✓" : "✗"}
                                    </span>
                                    {isCorrect(qNum) === false &&
                                    getCorrectAnswerText?.(qNum) != null ? (
                                        <>
                                            <span
                                                className="text-sm font-medium text-zinc-400 dark:text-zinc-500"
                                                aria-hidden
                                            >
                                                →
                                            </span>
                                            <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                                                {formatCorrectAnswer(
                                                    getCorrectAnswerText(qNum),
                                                )}
                                            </span>
                                        </>
                                    ) : null}
                                </span>
                            ) : null}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
