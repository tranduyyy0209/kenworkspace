"use client";
import React from "react";
import type { NotesNode, NotesSection, InlinePart, } from "@/lib/listening-notes-schema";
import { QBadge } from "./QBadge";
import { inputClass, ieltsCorrectAnswerArrowClass, ieltsCorrectAnswerHintClass } from "./questionStyles";
import { notesStructuredContentClass, notesSectionGapClass, notesSubtitleClass, notesTitleCenteredClass, notesSubsectionTitleClass, notesIntroLineClass, } from "./questionStyles";
import { HighlightableSegment } from "../HighlightContext";
import { PdfFillBlank } from "@/components/reading/reading-pdf-ui";
import { ListeningAnswerFeedback } from "@/components/listening/listening-answer-feedback";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
import { useIeltsQuestionTutorAvailable } from "@/components/ielts/IeltsQuestionTutorProvider";
import { useScrollToAnswer } from "../ScrollToAnswerContext";
/** Tiêu đề dạng I. / II. … (mục lớn giữa trang như Cambridge). */
function isRomanMajorSectionTitle(title: string | undefined): boolean {
    if (!title)
        return false;
    return /^[IVX]{1,4}\.\s/.test(title.trim());
}
type RendererProps = {
    section: NotesSection;
    sectionIndex: number;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    segmentIdPrefix: string;
    getCorrectAnswerText?: (qNum: number) => string | null;
    defaultWidth?: string;
    badgeVariant?: "badge" | "outline" | "pdf";
    isFirstSection?: boolean;
    /** Reading notes: keep blank + badge on same line as surrounding text. */
    compactInlineBlank?: boolean;
    pdfMode?: boolean;
    tutorAvailable?: boolean;
} & ListeningReviewExplanationProps;

type InlineProps = {
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | null;
    defaultWidth: string;
    badgeVariant: "badge" | "outline" | "pdf";
    compactInlineBlank?: boolean;
    pdfMode?: boolean;
    tutorAvailable?: boolean;
    scrollToAnswer?: ((qNum: number) => void) | null;
} & ListeningReviewExplanationProps;

function renderInlinePart(part: InlinePart, key: string | number, textSegmentId: string, props: InlineProps): React.ReactNode {
    if (part.type === "text") {
        if (part.boldLabel) {
            return (<HighlightableSegment key={key} id={textSegmentId} as="strong" className="font-semibold text-zinc-900 dark:text-zinc-100">
          {part.text}
        </HighlightableSegment>);
        }
        return (<HighlightableSegment key={key} id={textSegmentId}>
        {part.text}
      </HighlightableSegment>);
    }
    const { qNum } = part;
    const correct = props.isCorrect(qNum);
    const correctText = props.submitted &&
        correct === false &&
        props.getCorrectAnswerText
        ? props.getCorrectAnswerText(qNum)
        : null;
    // Wrong blank → show "→ correct answer" right after the input (both layouts).
    const showInlineHint = Boolean(
        props.submitted && correct === false && correctText,
    );
    // In compact mode, feedback is rendered below each line node by renderCompactFeedbacks
    const showReviewBlock = props.submitted && !props.pdfMode && correct !== null && !props.compactInlineBlank;
    if (props.compactInlineBlank) {
        return (
            <span
                key={key}
                id={`reading-answer-${qNum}`}
                className="mx-0.5 inline-flex flex-wrap items-baseline gap-0.5 align-baseline whitespace-normal"
                data-question-number={qNum}
            >
                <QBadge
                    qNum={qNum}
                    correct={correct}
                    variant={props.badgeVariant}
                />
                {props.pdfMode ? (
                    <PdfFillBlank value={props.answers[qNum]} />
                ) : props.submitted ? (
                    <span
                        aria-label={`Answer ${qNum}`}
                        className={`inline-flex h-8 items-center rounded-md border px-3 text-base text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 ${props.defaultWidth} ${
                            correct === true
                                ? "border-emerald-600/70 bg-white dark:border-emerald-500/60"
                                : correct === false
                                  ? "border-red-500/80 bg-white dark:border-red-500/70"
                                  : "border-zinc-300 dark:border-zinc-600"
                        }`}
                    >
                        {props.answers[qNum] ?? ""}
                    </span>
                ) : (
                    <input
                        type="text"
                        value={props.answers[qNum] ?? ""}
                        onChange={(e) =>
                            props.updateAnswer(qNum, e.target.value)
                        }
                        aria-label={`Answer ${qNum}`}
                        className={inputClass(correct, props.defaultWidth)}
                    />
                )}
                {showInlineHint ? (
                    <button
                        type="button"
                        onClick={() => props.scrollToAnswer?.(qNum)}
                        className="inline-flex cursor-pointer items-baseline gap-0.5 rounded-sm hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                    >
                        <span
                            className={ieltsCorrectAnswerArrowClass}
                            aria-hidden
                        >
                            →
                        </span>
                        <span className={ieltsCorrectAnswerHintClass}>
                            {correctText}
                        </span>
                    </button>
                ) : null}
            </span>
        );
    }
    const preloadedExplanation = props.getPreloadedExplanation?.(qNum) ?? null;
    const detailedExplanation = props.getDetailedExplanation?.(qNum) ?? null;
    return (
        <span
            key={key}
            className="mx-0.5 inline-flex flex-col items-start gap-1 align-baseline whitespace-normal"
            data-question-number={qNum}
        >
            <span className="inline align-baseline whitespace-normal">
                <QBadge
                    qNum={qNum}
                    correct={correct}
                    variant={props.badgeVariant}
                />
                {props.pdfMode ? (
                    <PdfFillBlank value={props.answers[qNum]} />
                ) : (
                    <input
                        type="text"
                        value={props.answers[qNum] ?? ""}
                        onChange={(e) => props.updateAnswer(qNum, e.target.value)}
                        disabled={props.submitted}
                        aria-label={`Answer ${qNum}`}
                        className={`${inputClass(correct, props.defaultWidth)} ml-1 inline-block align-baseline`}
                    />
                )}
                {!props.pdfMode && showInlineHint ? (
                    <button
                        type="button"
                        onClick={() => props.scrollToAnswer?.(qNum)}
                        className="ml-1 inline-flex cursor-pointer items-baseline gap-0.5 whitespace-nowrap rounded-sm hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                    >
                        <span className={ieltsCorrectAnswerArrowClass} aria-hidden>
                            →
                        </span>
                        <span className={ieltsCorrectAnswerHintClass}>
                            {correctText}
                        </span>
                    </button>
                ) : null}
            </span>
            {showReviewBlock ? (
                <ListeningAnswerFeedback
                    correct={correct}
                    correctText={correctText}
                    submitted={props.submitted}
                    preloadedExplanation={preloadedExplanation}
                    detailedExplanation={detailedExplanation}
                    questionNumber={qNum}
                    showExplanation={props.showExplanation}
                    onJumpToEvidence={props.onJumpToEvidence}
                    reviewedStoragePrefix={props.reviewedStoragePrefix}
                    hideCorrectLine={showInlineHint}
                    compact
                />
            ) : null}
        </span>
    );
}

/** Renders ListeningAnswerFeedback blocks below a line for all blanks in compact inline mode. */
function renderCompactFeedbacks(parts: InlinePart[], props: InlineProps): React.ReactNode {
    if (!props.compactInlineBlank || !props.submitted || props.pdfMode) return null;
    const blanks = parts.filter((p): p is Extract<InlinePart, { type: "blank" }> => p.type === "blank");
    if (blanks.length === 0) return null;
    const feedbacks = blanks.map(({ qNum }) => {
        const correct = props.isCorrect(qNum);
        if (correct === null) return null;
        const preloadedExplanation = props.getPreloadedExplanation?.(qNum) ?? null;
        const detailedExplanation = props.getDetailedExplanation?.(qNum) ?? null;
        const correctText =
            correct === false && props.getCorrectAnswerText
                ? props.getCorrectAnswerText(qNum)
                : null;
        return (
            <ListeningAnswerFeedback
                key={qNum}
                correct={correct}
                correctText={correctText}
                submitted={props.submitted}
                preloadedExplanation={preloadedExplanation}
                detailedExplanation={detailedExplanation}
                questionNumber={qNum}
                showExplanation={props.showExplanation}
                onJumpToEvidence={props.onJumpToEvidence}
                reviewedStoragePrefix={props.reviewedStoragePrefix}
                compact
            />
        );
    }).filter((f): f is React.ReactElement => f !== null);
    if (feedbacks.length === 0) return null;
    return <div className="mt-1.5 space-y-1 pl-1">{feedbacks}</div>;
}

function renderNode(
    node: NotesNode,
    nodeIndex: number,
    segmentIdPrefix: string,
    inlineProps: InlineProps,
    bulletStyle?: import("@/lib/listening-notes-schema").NotesBulletStyle,
): React.ReactNode {
    const segId = `${segmentIdPrefix}-${nodeIndex}`;
    switch (node.type) {
        case "title":
            return (<p key={nodeIndex} className={`${notesTitleCenteredClass} mb-0.5`}>
          <HighlightableSegment id={segId}>{node.text}</HighlightableSegment>
        </p>);
        case "paragraph": {
            const feedbacks = renderCompactFeedbacks(node.parts, inlineProps);
            return (
                <div key={nodeIndex}>
                    <p className="leading-normal">
                        {node.parts.map((p, i) => renderInlinePart(p, i, `${segId}-p${i}`, inlineProps))}
                    </p>
                    {feedbacks}
                </div>
            );
        }
        case "bullet": {
            const hyphenPlus =
                bulletStyle === "hyphen-plus" || bulletStyle === "hyphen-circle";
            const isSub = node.level === 1;
            const stripLead = (parts: typeof node.parts) => {
                if (parts.length === 0 || parts[0].type !== "text")
                    return parts;
                const re = hyphenPlus
                    ? isSub
                        ? bulletStyle === "hyphen-circle"
                            ? /^\s*[○◦]\s*/
                            : /^\s*\+\s*/
                        : /^\s*-\s*/
                    : isSub
                      ? /^\s*(?:–|-|•|●|•)\s+/
                      : /^\s*(?:●|•|•)\s+/;
                const t = parts[0].text.replace(re, "");
                if (t === parts[0].text)
                    return parts;
                const next = [...parts] as typeof parts;
                (next[0] as {
                    type: "text";
                    text: string;
                }).text = t;
                return next;
            };
            const displayParts = stripLead(node.parts);
            const marker = hyphenPlus
                ? bulletStyle === "hyphen-circle"
                    ? isSub
                        ? "○"
                        : "-"
                    : isSub
                      ? "+"
                      : "-"
                : isSub
                  ? "–"
                  : "•";
            const feedbacks = renderCompactFeedbacks(node.parts, inlineProps);
            return (
                <div key={nodeIndex} className={isSub ? "pl-3 sm:pl-5" : ""}>
                    <div className={`flex items-baseline gap-1.5 leading-normal`}>
                        {marker ? (<span className="shrink-0 select-none font-medium text-zinc-800 dark:text-zinc-200" aria-hidden>
                            {marker}
                        </span>) : null}
                        <span className="min-w-0 flex-1">
                            {displayParts.map((p, i) => renderInlinePart(p, i, `${segId}-p${i}`, inlineProps))}
                        </span>
                    </div>
                    {feedbacks}
                </div>
            );
        }
        case "row": {
            const feedbacks = renderCompactFeedbacks(node.parts, inlineProps);
            return (
                <div key={nodeIndex}>
                    <div className="leading-normal">
                        {node.parts.map((p, i) =>
                            renderInlinePart(p, i, `${segId}-p${i}`, inlineProps),
                        )}
                    </div>
                    {feedbacks}
                </div>
            );
        }
        default:
            return null;
    }
}
export function NotesStructuredRenderer({ section, sectionIndex, answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, getCorrectAnswerText, defaultWidth = "min-w-[6.5rem]", badgeVariant = "outline", isFirstSection = false, compactInlineBlank = false, pdfMode = false, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, }: RendererProps) {
    const tutorAvailable = useIeltsQuestionTutorAvailable();
    const scrollToAnswer = useScrollToAnswer();
    const prefix = `${segmentIdPrefix}-sec-${sectionIndex}`;
    const inlineProps: InlineProps = {
        answers,
        updateAnswer,
        isCorrect,
        submitted,
        getCorrectAnswerText,
        defaultWidth,
        badgeVariant,
        compactInlineBlank,
        pdfMode,
        showExplanation,
        getPreloadedExplanation,
        getDetailedExplanation,
        onJumpToEvidence,
        reviewedStoragePrefix,
        tutorAvailable,
        scrollToAnswer,
    };
    const romanMajor = isRomanMajorSectionTitle(section.sectionTitle);
    const hyphenPlus =
        section.bulletStyle === "hyphen-plus" ||
        section.bulletStyle === "hyphen-circle";
    const titleCentered = isFirstSection || romanMajor;
    const titleLines = section.sectionTitle
        ? section.sectionTitle.split(/\n/)
        : [];
    const mainTitle = titleLines[0]?.trim() ?? "";
    const subtitle = titleLines
        .slice(1)
        .map((l) => l.trim())
        .filter(Boolean)
        .join(" ");
    const titleOnlySection = section.nodes.length === 0;
    const titleClass = titleOnlySection
        ? notesIntroLineClass
        : titleCentered
          ? `${notesTitleCenteredClass} mb-0.5${romanMajor && !isFirstSection ? " uppercase tracking-wide" : ""}`
          : notesSubsectionTitleClass;
    return (<div className={sectionIndex > 0 ? notesSectionGapClass : ""}>
      {mainTitle ? (<>
          <p className={titleClass}>
            <HighlightableSegment id={`${prefix}-title`}>
              {mainTitle}
            </HighlightableSegment>
          </p>
          {subtitle ? (<p className={titleCentered ? notesSubtitleClass : "mb-2 text-left text-base italic text-zinc-700 dark:text-zinc-300"}>
              <HighlightableSegment id={`${prefix}-subtitle`}>
                {subtitle}
              </HighlightableSegment>
            </p>) : null}
        </>) : null}
      <div className={section.sectionTitle ? "mt-1.5 " + notesStructuredContentClass : notesStructuredContentClass}>
        {section.nodes.map((node, i) =>
            renderNode(node, i, `${prefix}-node`, inlineProps, section.bulletStyle),
          )}
      </div>
    </div>);
}
