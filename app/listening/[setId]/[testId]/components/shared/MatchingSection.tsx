"use client";
import { HighlightableSegment } from "../HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { ListeningAnswerFeedback } from "@/components/listening/listening-answer-feedback";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
import { QBadge } from "./QBadge";
import { ieltsOptionsPanelClass, listeningSectionCardClass, matchingSelectClass } from "./questionStyles";
import { MatchingOptionLine } from "./MatchingOptionLine";

type Option = {
    letter: string;
    text: string;
};
type Item = {
    qNum: number;
    label: string | number;
};
type Props = {
    instruction: string;
    title?: string;
    optionsHeading?: string;
    itemsHeading?: string;
    itemsBullet?: boolean;
    sideBySide?: boolean;
    options: Option[];
    items: Item[];
    segmentIdPrefix: string;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | null;
    optionsPlainList?: boolean;
    optionsOnLeft?: boolean;
    instructionOutside?: boolean;
} & ListeningReviewExplanationProps;

function renderItemRow({
    qNum,
    label,
    options,
    segmentIdPrefix,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
    itemsBullet,
    showExplanation,
    getPreloadedExplanation,
    getDetailedExplanation,
    onJumpToEvidence,
    reviewedStoragePrefix,
}: {
    qNum: number;
    label: string | number;
    options: Option[];
    segmentIdPrefix: string;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | null;
    itemsBullet?: boolean;
} & ListeningReviewExplanationProps) {
    const correct = isCorrect(qNum);
    const correctText =
        submitted && correct === false && getCorrectAnswerText
            ? getCorrectAnswerText(qNum)
            : null;
    const preloadedExplanation = getPreloadedExplanation?.(qNum) ?? null;
    const detailedExplanation = getDetailedExplanation?.(qNum) ?? null;
    return (
        <li
            key={qNum}
            className="flex flex-col gap-1 text-base leading-normal"
            data-question-number={qNum}
        >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                {itemsBullet ? (
                    <span
                        className="shrink-0 select-none font-medium text-zinc-800 dark:text-zinc-200"
                        aria-hidden
                    >
                        •
                    </span>
                ) : null}
                <QBadge qNum={qNum} correct={correct} variant="outline" />
                <span className="text-zinc-700 dark:text-zinc-300">
                    <HighlightableSegment id={`${segmentIdPrefix}-item-${qNum}`}>
                        {String(label)}
                    </HighlightableSegment>
                </span>
                <select
                    value={answers[qNum] ?? ""}
                    onChange={(e) => updateAnswer(qNum, e.target.value)}
                    disabled={submitted}
                    className={`${matchingSelectClass(correct)} shrink-0`}
                >
                    <option value="">—</option>
                    {options.map(({ letter: L }) => (
                        <option key={L} value={L}>
                            {L}
                        </option>
                    ))}
                </select>
            </div>
            {submitted && correct !== null ? (
                <div className="pl-9 sm:pl-10">
                    <ListeningAnswerFeedback
                        correct={correct}
                        correctText={correctText}
                        submitted={submitted}
                        preloadedExplanation={preloadedExplanation}
                        detailedExplanation={detailedExplanation}
                        questionNumber={qNum}
                        showExplanation={showExplanation}
                        onJumpToEvidence={onJumpToEvidence}
                        reviewedStoragePrefix={reviewedStoragePrefix}
                    />
                </div>
            ) : null}
        </li>
    );
}

function sectionHeading(id: string, text: string) {
    return (
        <p className="mb-1.5 text-base font-semibold text-zinc-800 dark:text-zinc-200">
            <HighlightableSegment id={id}>{text}</HighlightableSegment>
        </p>
    );
}

export function MatchingSection({
    instruction,
    title,
    optionsHeading,
    itemsHeading,
    itemsBullet,
    sideBySide = false,
    optionsOnLeft = false,
    options,
    items,
    segmentIdPrefix,
    answers,
    updateAnswer,
    isCorrect,
    submitted,
    getCorrectAnswerText,
    optionsPlainList = false,
    instructionOutside,
    showExplanation,
    getPreloadedExplanation,
    getDetailedExplanation,
    onJumpToEvidence,
    reviewedStoragePrefix,
}: Props) {
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    const sortedItems = [...items].sort((a, b) => a.qNum - b.qNum);
    const reviewProps = {
        showExplanation,
        getPreloadedExplanation,
        getDetailedExplanation,
        onJumpToEvidence,
        reviewedStoragePrefix,
    };
    const optionsList = (
        <div className={ieltsOptionsPanelClass}>
            <ul className={optionsPlainList ? "list-none space-y-1" : "list-none space-y-1"}>
                {options.map(({ letter, text }) => (
                    <MatchingOptionLine
                        key={letter}
                        letter={letter}
                        text={text}
                        segmentId={seg(`opt-${letter}`)}
                    />
                ))}
            </ul>
        </div>
    );
    const itemsList = (
        <ul className="space-y-2">
            {sortedItems.map(({ qNum, label }) =>
                renderItemRow({
                    qNum,
                    label,
                    options,
                    segmentIdPrefix,
                    answers,
                    updateAnswer,
                    isCorrect,
                    submitted,
                    getCorrectAnswerText,
                    itemsBullet,
                    ...reviewProps,
                }),
            )}
        </ul>
    );
    const optionsBlock = (
        <div>
            {optionsHeading ? sectionHeading(seg("options-heading"), optionsHeading) : null}
            {optionsList}
        </div>
    );
    const itemsBlock = (
        <div>
            {itemsHeading ? sectionHeading(seg("items-heading"), itemsHeading) : null}
            {itemsList}
        </div>
    );
    return (
        <>
            {!instructionOutside ? (
                <p className="mb-2 text-base font-semibold text-zinc-800 dark:text-zinc-200">
                    <HighlightableSegment id={seg("inst")}>
                        <IeltsInstructionHighlight text={instruction} />
                    </HighlightableSegment>
                </p>
            ) : null}
            {title ? (
                <p className="mb-2 text-base font-semibold text-zinc-700 dark:text-zinc-300">
                    <HighlightableSegment id={seg("title")}>{title}</HighlightableSegment>
                </p>
            ) : null}
            <section className={`mt-2 ${listeningSectionCardClass} !px-4 !py-3 text-base`}>
                {sideBySide ? (
                    <div className="grid gap-4 md:grid-cols-2 md:items-start">
                        {optionsOnLeft ? (
                            <>
                                {optionsBlock}
                                {itemsBlock}
                            </>
                        ) : (
                            <>
                                {itemsBlock}
                                {optionsBlock}
                            </>
                        )}
                    </div>
                ) : (
                    // The questions on the left, the options (A, B, C…) on the right, so the
                    // whole box and every dropdown are in view at once. Stacked on phones.
                    <div className="grid gap-4 md:grid-cols-2 md:items-start">
                        {itemsBlock}
                        <div className="md:sticky md:top-2">{optionsBlock}</div>
                    </div>
                )}
            </section>
        </>
    );
}
