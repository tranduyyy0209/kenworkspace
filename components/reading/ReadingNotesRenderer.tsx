"use client";

import { NotesStructuredRenderer } from "@/app/listening/[setId]/[testId]/components/shared/NotesStructuredRenderer";
import { consolidateInlineBlankSuffixes } from "@/lib/listening-notes-schema";
import { HighlightableSegment, inputClass, ieltsSectionCardClass } from "@/components/ielts";
import { ReadingBlockIntro } from "@/components/reading/ReadingBlockIntro";
import { PdfFillBlank } from "@/components/reading/reading-pdf-ui";
import type {
    ReadingQuestionBlock,
    ReadingStructuredNotesBlock,
} from "@/lib/reading-content";

function formatCorrectAnswer(ans: string | string[] | undefined): string {
    if (ans == null) return "";
    return Array.isArray(ans) ? ans.join(" / ") : String(ans);
}

const readingInputClass = (correct: boolean | null) =>
    inputClass(correct, "w-[5.25rem] min-w-[4.5rem] max-w-[6rem]");

import { ReadingAnswerFeedback } from "@/components/reading/reading-answer-feedback";
import type { ExplanationFetchParams, ParsedExplanation } from "@/lib/ielts-explanation/types";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";

type Props = {
    block: ReadingStructuredNotesBlock;
    blockIndex: number;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | string[] | undefined;
    pdfMode?: boolean;
} & Pick<
    ListeningReviewExplanationProps,
    | "showExplanation"
    | "getPreloadedExplanation"
    | "onJumpToEvidence"
    | "reviewedStoragePrefix"
>;

export function ReadingNotesRenderer({
    block,
    blockIndex,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
    pdfMode = false,
    showExplanation,
    getPreloadedExplanation,
    onJumpToEvidence,
    reviewedStoragePrefix,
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

    return (
        <div className="ielts-reading-notes-block">
            <ReadingBlockIntro
                block={block as ReadingQuestionBlock}
                blockIndex={blockIndex}
            />

            <section className={`mt-2 w-full ${ieltsSectionCardClass}`}>
            {block.sections && block.sections.length > 0 ? (
                <div className="reading-notes-structured text-base">
                    {block.sections.map((section, sectionIndex) => (
                        <NotesStructuredRenderer
                            key={`${section.sectionTitle ?? "sec"}-${sectionIndex}`}
                            section={{
                                ...section,
                                nodes: consolidateInlineBlankSuffixes(
                                    section.nodes,
                                ),
                            }}
                            sectionIndex={sectionIndex}
                            answers={answers}
                            updateAnswer={updateAnswer}
                            isCorrect={isCorrect}
                            submitted={submitted}
                            segmentIdPrefix={`reading-b${blockIndex}`}
                            getCorrectAnswerText={getCorrect}
                            defaultWidth="w-[5.25rem] min-w-[4.5rem] max-w-[6rem]"
                            badgeVariant={pdfMode ? "pdf" : "badge"}
                            isFirstSection={sectionIndex === 0 && !block.title}
                            compactInlineBlank={
                                ("compactInlineBlank" in block
                                    ? block.compactInlineBlank
                                    : undefined) ?? true
                            }
                            pdfMode={pdfMode}
                            showExplanation={showExplanation}
                            getPreloadedExplanation={getPreloadedExplanation}
                            onJumpToEvidence={onJumpToEvidence}
                            reviewedStoragePrefix={reviewedStoragePrefix}
                        />
                    ))}
                </div>
            ) : (
                <div className="space-y-3 text-base leading-relaxed">
                    {(block.items ?? []).map(({ qNum, prefix, suffix }) => {
                        const correct = isCorrect(qNum);
                        return (
                        <div
                            key={qNum}
                            id={`reading-answer-${qNum}`}
                            className="ielts-reading-notes-line flex flex-col gap-1 pl-1 leading-7"
                            data-question-number={qNum}
                        >
                            <span className="min-w-0 flex-1">
                                <HighlightableSegment id={seg("pre", qNum)}>
                                    {prefix}
                                </HighlightableSegment>
                                {pdfMode ? (
                                    <PdfFillBlank value={answers[qNum]} />
                                ) : (
                                    <input
                                        type="text"
                                        value={answers[qNum] ?? ""}
                                        onChange={(e) =>
                                            updateAnswer(qNum, e.target.value)
                                        }
                                        disabled={submitted}
                                        aria-label={`Answer ${qNum}`}
                                        className={`mx-1 inline align-baseline ${readingInputClass(correct)}`}
                                    />
                                )}
                                {suffix ? (
                                    <HighlightableSegment id={seg("suf", qNum)}>
                                        {suffix}
                                    </HighlightableSegment>
                                ) : null}
                            </span>
                            {!pdfMode && submitted && correct !== null ? (
                                <ReadingAnswerFeedback
                                    correct={correct}
                                    correctText={
                                        correct === false
                                            ? formatCorrectAnswer(
                                                  getCorrectAnswerText?.(qNum),
                                              )
                                            : null
                                    }
                                    submitted={submitted}
                                    questionNumber={qNum}
                                    preloadedExplanation={
                                        getPreloadedExplanation?.(qNum) ?? null
                                    }
                                    showExplanation={showExplanation}
                                    onJumpToEvidence={onJumpToEvidence}
                                    reviewedStoragePrefix={reviewedStoragePrefix}
                                />
                            ) : null}
                        </div>
                        );
                    })}
                </div>
            )}
            </section>
        </div>
    );
}
