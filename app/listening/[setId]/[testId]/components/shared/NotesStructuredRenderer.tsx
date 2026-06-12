"use client";
import React from "react";
import type { NotesNode, NotesSection, InlinePart, } from "@/lib/listening-notes-schema";
import { QBadge } from "./QBadge";
import { inputClass, ieltsCorrectAnswerArrowClass, ieltsCorrectAnswerHintClass } from "./questionStyles";
import { notesStructuredContentClass, notesSectionGapClass, notesSubtitleClass, notesTitleCenteredClass, notesSubsectionTitleClass, notesIntroLineClass, } from "./questionStyles";
import { HighlightableSegment } from "../HighlightContext";
import { PdfFillBlank } from "@/components/reading/reading-pdf-ui";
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
};
function renderInlinePart(part: InlinePart, key: string | number, textSegmentId: string, props: {
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | null;
    defaultWidth: string;
    badgeVariant: "badge" | "outline" | "pdf";
    compactInlineBlank?: boolean;
    pdfMode?: boolean;
}): React.ReactNode {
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
    if (props.compactInlineBlank) {
        return (
            <span
                key={key}
                id={`reading-answer-${qNum}`}
                className="mx-0.5 inline-flex items-baseline gap-0.5 whitespace-normal align-baseline"
                data-question-number={qNum}
            >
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
                        onChange={(e) =>
                            props.updateAnswer(qNum, e.target.value)
                        }
                        disabled={props.submitted}
                        aria-label={`Answer ${qNum}`}
                        className={inputClass(correct, props.defaultWidth)}
                    />
                )}
                {!props.pdfMode && correctText ? (
                    <>
                        <span
                            className={ieltsCorrectAnswerArrowClass}
                            aria-hidden
                        >
                            →
                        </span>
                        <span className={ieltsCorrectAnswerHintClass}>
                            {correctText}
                        </span>
                    </>
                ) : null}
            </span>
        );
    }
    return (
        <span
            key={key}
            className="mx-0.5 inline align-baseline whitespace-normal"
            data-question-number={qNum}
        >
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
            {!props.pdfMode && correctText ? (
                <span className="ml-1 inline-flex items-baseline gap-0.5 whitespace-nowrap">
                    <span className={ieltsCorrectAnswerArrowClass} aria-hidden>
                        →
                    </span>
                    <span className={ieltsCorrectAnswerHintClass}>
                        {correctText}
                    </span>
                </span>
            ) : null}
        </span>
    );
}
function renderNode(
    node: NotesNode,
    nodeIndex: number,
    segmentIdPrefix: string,
    inlineProps: Parameters<typeof renderInlinePart>[3],
    bulletStyle?: import("@/lib/listening-notes-schema").NotesBulletStyle,
): React.ReactNode {
    const segId = `${segmentIdPrefix}-${nodeIndex}`;
    switch (node.type) {
        case "title":
            return (<p key={nodeIndex} className={`${notesTitleCenteredClass} mb-0.5`}>
          <HighlightableSegment id={segId}>{node.text}</HighlightableSegment>
        </p>);
        case "paragraph":
            return (<p key={nodeIndex} className="leading-normal">
          {node.parts.map((p, i) => renderInlinePart(p, i, `${segId}-p${i}`, inlineProps))}
        </p>);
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
                      ? /^\s*(?:\u2013|-|\u2022|●|•)\s+/
                      : /^\s*(?:●|•|\u2022)\s+/;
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
            return (<div key={nodeIndex} className={`flex items-baseline gap-1.5 leading-normal ${isSub ? "pl-3 sm:pl-5" : ""}`}>
          {marker ? (<span className="shrink-0 select-none font-medium text-zinc-800 dark:text-zinc-200" aria-hidden>
              {marker}
            </span>) : null}
          <span className="min-w-0 flex-1">
            {displayParts.map((p, i) => renderInlinePart(p, i, `${segId}-p${i}`, inlineProps))}
          </span>
        </div>);
        }
        case "row": {
            const hasLeadingBlank =
                node.parts[0]?.type === "blank" ||
                (node.parts.length > 1 && node.parts.some((p) => p.type === "blank"));
            if (hasLeadingBlank) {
                return (
                    <div
                        key={nodeIndex}
                        className="flex items-baseline gap-1.5 leading-normal"
                    >
                        <span
                            className="shrink-0 select-none font-medium text-zinc-800 dark:text-zinc-200"
                            aria-hidden
                        >
                            •
                        </span>
                        <span className="min-w-0 flex-1">
                            {node.parts.map((p, i) =>
                                renderInlinePart(
                                    p,
                                    i,
                                    `${segId}-p${i}`,
                                    inlineProps,
                                ),
                            )}
                        </span>
                    </div>
                );
            }
            return (
                <div key={nodeIndex} className="leading-normal">
                    {node.parts.map((p, i) =>
                        renderInlinePart(p, i, `${segId}-p${i}`, inlineProps),
                    )}
                </div>
            );
        }
        default:
            return null;
    }
}
export function NotesStructuredRenderer({ section, sectionIndex, answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, getCorrectAnswerText, defaultWidth = "min-w-[6.5rem]", badgeVariant = "outline", isFirstSection = false, compactInlineBlank = false, pdfMode = false, }: RendererProps) {
    const prefix = `${segmentIdPrefix}-sec-${sectionIndex}`;
    const inlineProps = {
        answers,
        updateAnswer,
        isCorrect,
        submitted,
        getCorrectAnswerText,
        defaultWidth,
        badgeVariant,
        compactInlineBlank,
        pdfMode,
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
