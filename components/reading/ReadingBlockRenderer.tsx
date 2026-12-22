"use client";

import { memo, type ReactNode } from "react";
import Image from "next/image";
import { HighlightableSegment, inputClass, selectClass, ieltsSectionCardClass, ieltsWrongOptionTextClass, ieltsCorrectOptionTextClass } from "@/components/ielts";
import { groupSummaryBlankParagraphs } from "@/lib/reading-passage-format";
import { QBadge } from "@/app/listening/[setId]/[testId]/components/shared/QBadge";
import type { ReadingQuestionBlock } from "@/lib/reading-content";
import { ReadingBlockIntro } from "@/components/reading/ReadingBlockIntro";
import { ReadingNotesRenderer } from "@/components/reading/ReadingNotesRenderer";
import { ReadingTableRenderer } from "@/components/reading/ReadingTableRenderer";
import { ReadingAnswerFeedback } from "@/components/reading/reading-answer-feedback";
import { useReadingExplanation } from "@/components/reading/ReadingExplanationContext";
import type { ExplanationFetchParams } from "@/lib/ielts-explanation/types";
import { ChooseTwoSection } from "@/app/listening/[setId]/[testId]/components/shared/ChooseTwoSection";
import {
    PdfFillBlank,
    PdfLetterBlank,
    PdfMcqOptions,
} from "@/components/reading/reading-pdf-ui";

function formatCorrectAnswer(ans: string | string[] | undefined): string {
    if (ans == null) return "";
    return Array.isArray(ans) ? ans.join(" / ") : String(ans);
}

const readingGapInputWidth = "w-[5.25rem] min-w-[4.5rem] max-w-[6rem]";

const readingInputClass = (correct: boolean | null) =>
    inputClass(correct, readingGapInputWidth);

const summarySelectClass = (correct: boolean | null) =>
    `${selectClass(correct)} inline-block w-[3.25rem] max-w-[4rem] shrink-0 align-baseline mx-0.5`;

const summaryInputClass = (correct: boolean | null) =>
    `${readingInputClass(correct)} inline-block align-baseline mx-0.5`;

const readingAnswerRowClass =
    "ielts-reading-answer-row flex flex-wrap items-start gap-x-2 gap-y-1.5";

function ReadingQuestionFeedbackBelow({
    qNum,
    correct,
    pdfMode,
    submitted,
    renderAnswerFeedback,
    indent = true,
}: {
    qNum: number;
    correct: boolean | null;
    pdfMode: boolean;
    submitted: boolean;
    renderAnswerFeedback: (qNum: number, correct: boolean | null) => ReactNode;
    indent?: boolean;
}) {
    if (pdfMode || !submitted || correct === null) return null;
    return (
        <div
            className={`ielts-reading-answer-feedback-slot w-full min-w-0 ${indent ? "sm:pl-10" : ""}`}
        >
            {renderAnswerFeedback(qNum, correct)}
        </div>
    );
}

const readingNarrowSelectClass = (correct: boolean | null) =>
    `${selectClass(correct)} h-10 w-[4.25rem] shrink-0 px-2 text-base`;

const readingTfngSelectClass = (correct: boolean | null) =>
    `${selectClass(correct)} h-10 w-[7.75rem] shrink-0 px-2 text-base`;

function ReadingSectionCard({ children }: { children: ReactNode }) {
    return (
        <section className={`mt-2 ${ieltsSectionCardClass}`}>{children}</section>
    );
}

export type ReadingBlockRendererProps = {
    block: ReadingQuestionBlock;
    blockIndex: number;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | string[] | undefined;
    getChooseTwoSelection?: (primaryQ: number, secondaryQ?: number) => string[];
    toggleChooseTwo?: (primaryQ: number, secondaryQ: number, letter: string) => void;
    /** Cambridge 11–19: one summary line per item, no paragraph grouping. */
    noParserRules?: boolean;
    /** Static layout for PDF export (no form controls). */
    pdfMode?: boolean;
    getExplanationParams?: (qNum: number) => ExplanationFetchParams | null;
    showExplanation?: boolean;
    onJumpToEvidence?: (quotes: string[], questionNumber?: number) => void;
    reviewedStoragePrefix?: string;
    autoOpenExplanationFor?: number | null;
};

function ReadingBlockRendererInner({
    block,
    blockIndex,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
    getChooseTwoSelection,
    toggleChooseTwo,
    noParserRules = false,
    pdfMode = false,
    getExplanationParams,
    showExplanation = false,
    onJumpToEvidence,
    reviewedStoragePrefix,
    autoOpenExplanationFor = null,
}: ReadingBlockRendererProps) {
    const seg = (suffix: string, qNum?: number) =>
        `reading-b${blockIndex}${qNum != null ? `-q${qNum}` : ""}-${suffix}`;
    const badgeVariant = pdfMode ? ("pdf" as const) : ("badge" as const);
    const { getExplanation, hasBulkResults } = useReadingExplanation();
    const renderAnswerFeedback = (qNum: number, correct: boolean | null) => (
        <ReadingAnswerFeedback
            correct={correct}
            correctText={
                correct === false
                    ? formatCorrectAnswer(getCorrectAnswerText?.(qNum))
                    : null
            }
            submitted={submitted}
            questionNumber={qNum}
            preloadedExplanation={getExplanation(qNum) ?? null}
            explanationParams={
                hasBulkResults ? null : (getExplanationParams?.(qNum) ?? null)
            }
            showExplanation={showExplanation && !pdfMode}
            onJumpToEvidence={onJumpToEvidence}
            reviewedStoragePrefix={reviewedStoragePrefix}
            initialOpen={autoOpenExplanationFor === qNum}
        />
    );

    if (block.type === "notes") {
        return (
            <ReadingNotesRenderer
                block={block}
                blockIndex={blockIndex}
                answers={answers}
                updateAnswer={updateAnswer}
                isCorrect={isCorrect}
                submitted={submitted}
                getCorrectAnswerText={getCorrectAnswerText}
                pdfMode={pdfMode}
                showExplanation={showExplanation}
                getPreloadedExplanation={(qNum) => getExplanation(qNum) ?? null}
                onJumpToEvidence={onJumpToEvidence}
                reviewedStoragePrefix={reviewedStoragePrefix}
            />
        );
    }

    if (block.type === "tableCompletion") {
        return (
            <ReadingTableRenderer
                block={block}
                blockIndex={blockIndex}
                answers={answers}
                updateAnswer={updateAnswer}
                isCorrect={isCorrect}
                submitted={submitted}
                getCorrectAnswerText={getCorrectAnswerText}
                pdfMode={pdfMode}
            />
        );
    }

    if (block.type === "trueFalseNg") {
        const options =
            block.variant === "yesNoNg"
                ? [
                      { value: "YES", label: "YES" },
                      { value: "NO", label: "NO" },
                      { value: "NOT GIVEN", label: "NOT GIVEN" },
                  ]
                : [
                      { value: "TRUE", label: "TRUE" },
                      { value: "FALSE", label: "FALSE" },
                      { value: "NOT GIVEN", label: "NOT GIVEN" },
                  ];
        return (
            <div className="ielts-reading-tfng-block space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                <ul className="ielts-reading-tfng-questions space-y-2">
                    {block.questions.map(({ qNum, text }) => {
                        const correct = isCorrect(qNum);
                        const val = answers[qNum] ?? "";
                        return (
                            <li
                                key={qNum}
                                id={`reading-answer-${qNum}`}
                                className="space-y-1.5"
                                data-question-number={qNum}
                            >
                                <div className={readingAnswerRowClass}>
                                <QBadge
                                    qNum={qNum}
                                    correct={correct}
                                    variant={badgeVariant}
                                />
                                {pdfMode ? (
                                    <span className="ielts-pdf-tfng-blank">
                                        {val || " "}
                                    </span>
                                ) : (
                                    <select
                                        value={val}
                                        onChange={(e) =>
                                            updateAnswer(qNum, e.target.value)
                                        }
                                        disabled={submitted}
                                        aria-label={`Answer ${qNum}`}
                                        className={readingTfngSelectClass(correct)}
                                    >
                                        <option value=""> </option>
                                        {options.map(({ value, label }) => (
                                            <option key={value} value={value}>
                                                {label}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                <div className="ielts-reading-question-text min-w-0 flex-1">
                                    <HighlightableSegment
                                        id={seg("q", qNum)}
                                    >
                                        {text}
                                    </HighlightableSegment>
                                </div>
                                </div>
                                <ReadingQuestionFeedbackBelow
                                    qNum={qNum}
                                    correct={correct}
                                    pdfMode={pdfMode}
                                    submitted={submitted}
                                    renderAnswerFeedback={renderAnswerFeedback}
                                />
                            </li>
                        );
                    })}
                </ul>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "paragraphMatch") {
        return (
            <div className="ielts-reading-tfng-block space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                {block.exampleText ? (
                    <p className="ielts-reading-example mb-3 whitespace-pre-line">
                        <HighlightableSegment id={seg("example")}>
                            {block.exampleText}
                        </HighlightableSegment>
                    </p>
                ) : null}
                {block.headings ? (
                    <>
                        {block.listTitle ? (
                            <p className="mb-2 text-base font-semibold text-zinc-600 dark:text-zinc-400">
                                <HighlightableSegment id={seg("listtitle")}>
                                    {block.listTitle}
                                </HighlightableSegment>
                            </p>
                        ) : null}
                        <ul className="ielts-reading-list-box mb-4">
                            {block.headings.map(({ letter, text }) => (
                                <li key={letter}>
                                    <strong className="font-semibold">
                                        {letter}
                                    </strong>{" "}
                                    <HighlightableSegment
                                        id={seg(`h-${letter}`)}
                                    >
                                        {text}
                                    </HighlightableSegment>
                                </li>
                            ))}
                        </ul>
                    </>
                ) : null}
                <ul className="ielts-reading-tfng-questions space-y-2">
                    {block.items.map(({ qNum, text }) => {
                        const correct = isCorrect(qNum);
                        const val = answers[qNum] ?? "";
                        const showText = text.trim().length > 0;
                        return (
                            <li
                                key={qNum}
                                id={`reading-answer-${qNum}`}
                                className="space-y-1.5"
                                data-question-number={qNum}
                            >
                                <div className={readingAnswerRowClass}>
                                <QBadge
                                    qNum={qNum}
                                    correct={correct}
                                    variant={badgeVariant}
                                />
                                {pdfMode ? (
                                    <PdfLetterBlank value={val} />
                                ) : (
                                    <select
                                        value={val}
                                        onChange={(e) =>
                                            updateAnswer(qNum, e.target.value)
                                        }
                                        disabled={submitted}
                                        aria-label={`Answer ${qNum}`}
                                        className={readingNarrowSelectClass(correct)}
                                    >
                                        <option value=""> </option>
                                        {block.letters.map((L) => (
                                            <option key={L} value={L}>
                                                {L}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                {showText ? (
                                <div className="ielts-reading-question-text min-w-0 flex-1">
                                    <HighlightableSegment id={seg("q", qNum)}>
                                        {text}
                                    </HighlightableSegment>
                                </div>
                                ) : null}
                                </div>
                                {showText ? (
                                <ReadingQuestionFeedbackBelow
                                    qNum={qNum}
                                    correct={correct}
                                    pdfMode={pdfMode}
                                    submitted={submitted}
                                    renderAnswerFeedback={renderAnswerFeedback}
                                />
                                ) : !pdfMode && submitted ? (
                                <ReadingQuestionFeedbackBelow
                                    qNum={qNum}
                                    correct={correct}
                                    pdfMode={pdfMode}
                                    submitted={submitted}
                                    renderAnswerFeedback={renderAnswerFeedback}
                                    indent={false}
                                />
                                ) : null}
                            </li>
                        );
                    })}
                </ul>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "sentenceCompletion") {
        return (
            <div className="space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                {block.images?.map((img) => (
                    <Image
                        key={img.src}
                        src={img.src}
                        alt={img.alt}
                        width={img.width}
                        height={img.height}
                        sizes="(max-width: 768px) 100vw, 640px"
                        className="mx-auto mb-4 h-auto w-full max-w-xl rounded-md border border-zinc-200 bg-white"
                    />
                ))}
                <ul className="ielts-reading-tfng-questions space-y-3 text-base">
                    {block.items.map(({ qNum, textBefore, textAfter }) => {
                        const correct = isCorrect(qNum);
                        return (
                            <li
                                key={qNum}
                                id={`reading-answer-${qNum}`}
                                className="space-y-1.5"
                                data-question-number={qNum}
                            >
                                <div className="flex flex-wrap items-baseline gap-2 leading-relaxed">
                                <QBadge
                                    qNum={qNum}
                                    correct={correct}
                                    variant={badgeVariant}
                                />
                                <span className="min-w-0 flex-1">
                                <HighlightableSegment id={seg("before", qNum)}>
                                    {textBefore}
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
                                        className={readingInputClass(correct)}
                                    />
                                )}
                                {textAfter != null ? (
                                    <HighlightableSegment id={seg("after", qNum)}>
                                        {textAfter}
                                    </HighlightableSegment>
                                ) : null}
                                </span>
                                </div>
                                <ReadingQuestionFeedbackBelow
                                    qNum={qNum}
                                    correct={correct}
                                    pdfMode={pdfMode}
                                    submitted={submitted}
                                    renderAnswerFeedback={renderAnswerFeedback}
                                />
                            </li>
                        );
                    })}
                </ul>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "matchPerson") {
        return (
            <div className="ielts-reading-tfng-block space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                <p className="mb-2 text-base font-semibold text-zinc-600 dark:text-zinc-400">
                    <HighlightableSegment id={seg("listlabel")}>
                        {block.listLabel ?? "List of Endings"}
                    </HighlightableSegment>
                </p>
                <ul className="ielts-reading-list-box mb-4">
                    {block.people.map(({ letter, name }) => (
                        <li key={letter}>
                            <strong className="font-semibold">{letter}</strong>{" "}
                            <HighlightableSegment id={seg(`person-${letter}`)}>
                                {name}
                            </HighlightableSegment>
                        </li>
                    ))}
                </ul>
                <ul className="ielts-reading-tfng-questions space-y-2">
                    {block.items.map(({ qNum, text }) => {
                        const correct = isCorrect(qNum);
                        const val = answers[qNum] ?? "";
                        return (
                            <li
                                key={qNum}
                                id={`reading-answer-${qNum}`}
                                className="space-y-1.5"
                                data-question-number={qNum}
                            >
                                <div className={readingAnswerRowClass}>
                                <QBadge
                                    qNum={qNum}
                                    correct={correct}
                                    variant={badgeVariant}
                                />
                                {pdfMode ? (
                                    <PdfLetterBlank value={val} />
                                ) : (
                                    <select
                                        value={val}
                                        onChange={(e) =>
                                            updateAnswer(qNum, e.target.value)
                                        }
                                        disabled={submitted}
                                        aria-label={`Answer ${qNum}`}
                                        className={readingNarrowSelectClass(correct)}
                                    >
                                        <option value=""> </option>
                                        {block.people.map(({ letter: L }) => (
                                            <option key={L} value={L}>
                                                {L}
                                            </option>
                                        ))}
                                    </select>
                                )}
                                <div className="ielts-reading-question-text min-w-0 flex-1">
                                    <HighlightableSegment id={seg("q", qNum)}>
                                        {text}
                                    </HighlightableSegment>
                                </div>
                                </div>
                                <ReadingQuestionFeedbackBelow
                                    qNum={qNum}
                                    correct={correct}
                                    pdfMode={pdfMode}
                                    submitted={submitted}
                                    renderAnswerFeedback={renderAnswerFeedback}
                                />
                            </li>
                        );
                    })}
                </ul>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "summary") {
        if (block.sections?.length) {
            return (
                <ReadingNotesRenderer
                    block={block}
                    blockIndex={blockIndex}
                    answers={answers}
                    updateAnswer={updateAnswer}
                    isCorrect={isCorrect}
                    submitted={submitted}
                    getCorrectAnswerText={getCorrectAnswerText}
                    pdfMode={pdfMode}
                    showExplanation={showExplanation}
                    getPreloadedExplanation={(qNum) =>
                        getExplanation(qNum) ?? null
                    }
                    onJumpToEvidence={onJumpToEvidence}
                    reviewedStoragePrefix={reviewedStoragePrefix}
                />
            );
        }
        const items = block.items ?? [];
        const flowingSummary = items.some((item) => !item.prefix.trim());
        const paragraphs =
            noParserRules && !flowingSummary
                ? items.map((item) => [item])
                : groupSummaryBlankParagraphs(items);
        return (
            <div className="space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                <div className="summary-body leading-relaxed">
                    {paragraphs.map((group, gi) => (
                        <p key={gi}>
                            {group.map(({ qNum, prefix, suffix }) => {
                                const correct = isCorrect(qNum);
                                return (
                                    <span
                                        key={qNum}
                                        id={`reading-answer-${qNum}`}
                                        className="inline"
                                    >
                                        <HighlightableSegment
                                            id={seg("pre", qNum)}
                                        >
                                            {prefix}
                                        </HighlightableSegment>
                                        {pdfMode ? (
                                            <>
                                                <QBadge
                                                    qNum={qNum}
                                                    correct={correct}
                                                    variant="pdf"
                                                />
                                                <PdfFillBlank
                                                    value={answers[qNum]}
                                                />
                                            </>
                                        ) : (
                                            <span className="inline-flex items-baseline gap-1 align-baseline mx-0.5">
                                                <QBadge
                                                    qNum={qNum}
                                                    correct={correct}
                                                    variant={badgeVariant}
                                                />
                                                <input
                                                    type="text"
                                                    value={answers[qNum] ?? ""}
                                                    onChange={(e) =>
                                                        updateAnswer(
                                                            qNum,
                                                            e.target.value,
                                                        )
                                                    }
                                                    disabled={submitted}
                                                    className={summaryInputClass(
                                                        correct,
                                                    )}
                                                    aria-label={`Answer ${qNum}`}
                                                />
                                            </span>
                                        )}
                                        {suffix != null ? (
                                            <HighlightableSegment
                                                id={seg("suf", qNum)}
                                            >
                                                {suffix}
                                            </HighlightableSegment>
                                        ) : null}
                            {!pdfMode && submitted && correct !== null
                                ? renderAnswerFeedback(qNum, correct)
                                : null}
                                    </span>
                                );
                            })}
                        </p>
                    ))}
                </div>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "chooseTwo") {
        const [primary, secondary] = block.qNums;
        const pairCorrect =
            !submitted
                ? null
                : block.qNums.every((n) => isCorrect(n) === true);
        return (
            <div
                className="ielts-reading-choose-two-block space-y-3"
                id={`reading-answer-${primary}`}
            >
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                {getChooseTwoSelection && toggleChooseTwo && !pdfMode ? (
                    <ChooseTwoSection
                        block={block}
                        segmentIdPrefix={seg("ct2")}
                        isCorrect={isCorrect}
                        submitted={submitted}
                        getChooseTwoSelection={getChooseTwoSelection}
                        toggleChooseTwo={toggleChooseTwo}
                        getCorrectAnswerText={(q) =>
                            getCorrectAnswerText?.(q) != null
                                ? String(getCorrectAnswerText(q))
                                : null
                        }
                        instructionOutside
                        renderAnswerFeedback={(qNum, correct) =>
                            renderAnswerFeedback(qNum, correct)
                        }
                    />
                ) : (
                    <ReadingSectionCard>
                        <div className="mb-2 flex flex-wrap items-baseline gap-2">
                            <QBadge
                                qNum={primary}
                                correct={pairCorrect}
                                variant={badgeVariant}
                                label={`${primary}–${secondary}`}
                            />
                            <span className="text-base font-semibold text-zinc-800 dark:text-zinc-200">
                                {block.question}
                            </span>
                        </div>
                        <ul className="space-y-2 pl-1">
                            {block.options.map(({ letter, text }) => (
                                <li key={letter} className="flex gap-2 text-base">
                                    <span className="font-semibold">{letter}</span>
                                    <span>{text}</span>
                                </li>
                            ))}
                        </ul>
                    </ReadingSectionCard>
                )}
            </div>
        );
    }

    if (block.type === "multipleChoice") {
        return (
            <div className="ielts-reading-mc-block space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                <div className="space-y-4">
                {block.questions.map(({ qNum, text, options }) => {
                    const correct = isCorrect(qNum);
                    const val = answers[qNum] ?? "";
                    return (
                        <div
                            key={qNum}
                            id={`reading-answer-${qNum}`}
                            className="ielts-reading-mc-item space-y-1.5"
                            data-question-number={qNum}
                        >
                            <div className="ielts-reading-mc-stem flex items-start gap-2">
                                <QBadge
                                    qNum={qNum}
                                    correct={correct}
                                    variant={badgeVariant}
                                />
                                <div className="ielts-reading-question-text min-w-0 flex-1">
                                    <HighlightableSegment id={seg("q", qNum)}>
                                        {text}
                                    </HighlightableSegment>
                                </div>
                            </div>
                            <ReadingQuestionFeedbackBelow
                                qNum={qNum}
                                correct={correct}
                                pdfMode={pdfMode}
                                submitted={submitted}
                                renderAnswerFeedback={renderAnswerFeedback}
                            />
                            {pdfMode ? (
                                <PdfMcqOptions
                                    options={options}
                                    selected={val || undefined}
                                />
                            ) : (
                                <ul className="ielts-reading-option-list">
                                    {options.map(({ letter, text: optText }) => {
                                        const isWrongChoice =
                                            submitted &&
                                            correct === false &&
                                            val === letter;
                                        const isCorrectChoice =
                                            submitted &&
                                            correct === true &&
                                            val === letter;
                                        return (
                                            <li key={letter}>
                                                <label
                                                    className={`flex cursor-pointer items-start gap-2 text-base ${
                                                        isWrongChoice
                                                            ? ieltsWrongOptionTextClass
                                                            : ""
                                                    } ${
                                                        isCorrectChoice
                                                            ? `font-medium ${ieltsCorrectOptionTextClass}`
                                                            : ""
                                                    }`}
                                                >
                                                    <input
                                                        type="radio"
                                                        name={`mc-${qNum}`}
                                                        value={letter}
                                                        checked={val === letter}
                                                        onChange={() =>
                                                            updateAnswer(
                                                                qNum,
                                                                letter,
                                                            )
                                                        }
                                                        disabled={submitted}
                                                        className="mt-0.5 shrink-0 border-zinc-300 text-zinc-900 focus:ring-zinc-400"
                                                    />
                                                    <span>
                                                        <strong>
                                                            {letter}.
                                                        </strong>{" "}
                                                        <HighlightableSegment
                                                            id={seg(
                                                                `opt-${qNum}-${letter}`,
                                                            )}
                                                        >
                                                            {optText}
                                                        </HighlightableSegment>
                                                    </span>
                                                </label>
                                            </li>
                                        );
                                    })}
                                </ul>
                            )}
                        </div>
                    );
                })}
                </div>
                </ReadingSectionCard>
            </div>
        );
    }

    if (block.type === "summaryFromList") {
        const flowingSummary = block.items.some((item) => !item.prefix.trim());
        const paragraphs =
            noParserRules && !flowingSummary
                ? block.items.map((item) => [item])
                : groupSummaryBlankParagraphs(block.items);
        return (
            <div className="space-y-3">
                <ReadingBlockIntro block={block} blockIndex={blockIndex} />
                <ReadingSectionCard>
                <div className="summary-options-grid ielts-reading-list-box mb-4">
                    {block.options.map(({ letter, text }) => (
                        <p key={letter}>
                            <strong>{letter}.</strong>{" "}
                            <HighlightableSegment id={seg(`opt-${letter}`)}>
                                {text}
                            </HighlightableSegment>
                        </p>
                    ))}
                </div>
                <div className="summary-body">
                    {paragraphs.map((group, gi) => (
                        <p key={gi}>
                            {group.map(({ qNum, prefix, suffix }) => {
                                const correct = isCorrect(qNum);
                                return (
                                    <span
                                        key={qNum}
                                        id={`reading-answer-${qNum}`}
                                        className="inline"
                                    >
                                        <HighlightableSegment
                                            id={seg("pre", qNum)}
                                        >
                                            {prefix}
                                        </HighlightableSegment>
                                        {pdfMode ? (
                                            <>
                                                <QBadge
                                                    qNum={qNum}
                                                    correct={correct}
                                                    variant="pdf"
                                                />
                                                <PdfLetterBlank
                                                    value={answers[qNum]}
                                                />
                                            </>
                                        ) : (
                                            <span className="inline-flex items-baseline gap-1 align-baseline mx-0.5">
                                                <QBadge
                                                    qNum={qNum}
                                                    correct={correct}
                                                    variant={badgeVariant}
                                                />
                                                <select
                                                    value={answers[qNum] ?? ""}
                                                    onChange={(e) =>
                                                        updateAnswer(
                                                            qNum,
                                                            e.target.value,
                                                        )
                                                    }
                                                    disabled={submitted}
                                                    aria-label={`Answer ${qNum}`}
                                                    className={summarySelectClass(
                                                        correct,
                                                    )}
                                                >
                                                    <option value=""> </option>
                                                    {block.options.map(
                                                        ({ letter }) => (
                                                            <option
                                                                key={letter}
                                                                value={letter}
                                                            >
                                                                {letter}
                                                            </option>
                                                        ),
                                                    )}
                                                </select>
                                            </span>
                                        )}
                                        {suffix != null ? (
                                            <HighlightableSegment
                                                id={seg("suf", qNum)}
                                            >
                                                {suffix}
                                            </HighlightableSegment>
                                        ) : null}
                            {!pdfMode && submitted && correct !== null
                                ? renderAnswerFeedback(qNum, correct)
                                : null}
                                    </span>
                                );
                            })}
                        </p>
                    ))}
                </div>
                </ReadingSectionCard>
            </div>
        );
    }

    return null;
}

export const ReadingBlockRenderer = memo(ReadingBlockRendererInner);
