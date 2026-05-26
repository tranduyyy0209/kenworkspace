"use client";
import React from "react";
import type { NotesNode, NotesSection, InlinePart, } from "@/lib/listening-notes-schema";
import { QBadge } from "./QBadge";
import { inputClass } from "./questionStyles";
import { notesContentClass, notesSectionGapClass, notesTitleCenteredClass, } from "./questionStyles";
import { HighlightableSegment } from "../HighlightContext";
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
    badgeVariant?: "badge" | "outline";
    isFirstSection?: boolean;
    /** Reading notes: keep blank + badge on same line as surrounding text. */
    compactInlineBlank?: boolean;
};
function renderInlinePart(part: InlinePart, key: string | number, textSegmentId: string, props: {
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getCorrectAnswerText?: (qNum: number) => string | null;
    defaultWidth: string;
    badgeVariant: "badge" | "outline";
    compactInlineBlank?: boolean;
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
                className="mx-0.5 inline align-baseline whitespace-normal"
                data-question-number={qNum}
            >
                <input
                    type="text"
                    value={props.answers[qNum] ?? ""}
                    onChange={(e) => props.updateAnswer(qNum, e.target.value)}
                    disabled={props.submitted}
                    aria-label={`Answer ${qNum}`}
                    className={inputClass(correct, props.defaultWidth)}
                />
                {correctText ? (
                    <>
                        <span
                            className="mx-0.5 text-sm font-medium text-zinc-400 dark:text-zinc-500"
                            aria-hidden
                        >
                            →
                        </span>
                        <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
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
            className="mx-0.5 inline-flex items-baseline gap-1.5 align-baseline whitespace-nowrap"
            data-question-number={qNum}
        >
            <QBadge
                qNum={qNum}
                correct={correct}
                variant={props.badgeVariant}
            />
            <input
                type="text"
                value={props.answers[qNum] ?? ""}
                onChange={(e) => props.updateAnswer(qNum, e.target.value)}
                disabled={props.submitted}
                aria-label={`Answer ${qNum}`}
                className={inputClass(correct, props.defaultWidth)}
            />
            {correctText ? (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    ({correctText})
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
            return (<p key={nodeIndex} className="leading-6">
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
                            ? /^[○◦]\s*/
                            : /^\+\s*/
                        : /^-\s*/
                    : isSub
                      ? /^(?:\u2013|-|\u2022|●|•)\s+/
                      : /^(?:●|•|\u2022)\s+/;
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
                  : null;
            return (<div key={nodeIndex} className={`flex items-baseline gap-2 leading-7 ${isSub ? "pl-3 sm:pl-5" : ""}`}>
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
                        className="flex items-baseline gap-2 leading-7"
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
                <div key={nodeIndex} className="leading-7">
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
export function NotesStructuredRenderer({ section, sectionIndex, answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, getCorrectAnswerText, defaultWidth = "min-w-[6.5rem]", badgeVariant = "outline", isFirstSection = false, compactInlineBlank = false, }: RendererProps) {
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
    };
    const romanMajor = isRomanMajorSectionTitle(section.sectionTitle);
    const hyphenPlus =
        section.bulletStyle === "hyphen-plus" ||
        section.bulletStyle === "hyphen-circle";
    const titleCentered = isFirstSection || romanMajor;
    const subsectionTitleClass =
        "mb-1 text-left text-base font-bold text-zinc-900 dark:text-zinc-100";
    return (<div className={sectionIndex > 0 ? notesSectionGapClass : ""}>
      {section.sectionTitle && (<p className={titleCentered
                ? `${notesTitleCenteredClass} mb-1${romanMajor && !isFirstSection ? " uppercase tracking-wide" : ""}`
                : subsectionTitleClass}>
          <HighlightableSegment id={`${prefix}-title`}>
            {section.sectionTitle}
          </HighlightableSegment>
        </p>)}
      <div className={section.sectionTitle ? "mt-1 " + notesContentClass : notesContentClass}>
        {section.nodes.map((node, i) =>
            renderNode(node, i, `${prefix}-node`, inlineProps, section.bulletStyle),
          )}
      </div>
    </div>);
}
