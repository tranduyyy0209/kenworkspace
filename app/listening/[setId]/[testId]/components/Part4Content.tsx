"use client";
import { memo } from "react";
import type { Part4NotesContentData, Part4ContentData } from "@/lib/listening-part-content";
import { HighlightableSegment } from "./HighlightContext";
import { GenericPartContent } from "./GenericPartContent";
import { isCambridgeNoParserRange } from "@/lib/cambridge-no-parser";
import { sectionInFocus } from "@/lib/listening-practice-sections";
import {
    parseNotesSection,
    parseNotesSectionLinear,
    consolidateInlineBlankSuffixes,
    type NotesSection,
} from "@/lib/listening-notes-schema";
import { NotesStructuredRenderer } from "./shared/NotesStructuredRenderer";
import { QBadge } from "./shared/QBadge";
import { QuestionBlockHeading } from "./shared/QuestionBlockHeading";
import { SingleChoiceSection } from "./shared/SingleChoiceSection";
import { ieltsPlainInstructionsClass, listeningSectionCardClass, notesTitleCenteredClass, } from "./shared/questionStyles";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
type Props = {
    setId?: string;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    segmentIdPrefix: string;
    content?: Part4NotesContentData | Part4ContentData | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    focusRange?: { from: number; to: number } | null;
    pdfMode?: boolean;
} & ListeningReviewExplanationProps;
function isPart4ContentData(c: Props["content"]): c is Part4ContentData {
    return c != null && typeof c === "object" && "singleChoice" in c && "notes" in c;
}
function isNotesContent(c: Props["content"]): c is Part4NotesContentData {
    return c != null && typeof c === "object" && "sections" in c && !("singleChoice" in c);
}
function parsePart4Section(
    section: {
        title: string;
        content?: import("@/lib/listening-part-content").Part1CellPart[];
        nodes?: import("@/lib/listening-notes-schema").NotesNode[];
        bulletStyle?: import("@/lib/listening-notes-schema").NotesBulletStyle;
    },
    linear: boolean,
    defaultBulletStyle?: import("@/lib/listening-notes-schema").NotesBulletStyle,
): NotesSection {
    if (section.nodes?.length) {
        return {
            sectionTitle: section.title.trim() || undefined,
            bulletStyle: section.bulletStyle ?? defaultBulletStyle,
            nodes: consolidateInlineBlankSuffixes(section.nodes),
        };
    }
    const normalizedContent = linear
        ? section.content ?? []
        : (section.content ?? []).map((part) => {
              if (!("text" in part) || typeof part.text !== "string")
                  return part;
              const t = part.text
                  .replace(/^\n+/, "")
                  .replace(/\n{2,}/g, "\n");
              return { ...part, text: t };
          });
    const bulletStyle = section.bulletStyle ?? defaultBulletStyle ?? "default";
    const opts = {
        sectionTitle: section.title,
        keepDashBullet: bulletStyle === "default" ? (true as const) : (false as const),
        bulletStyle: bulletStyle as import("@/lib/listening-notes-schema").NotesBulletStyle,
    };
    return linear
        ? parseNotesSectionLinear(normalizedContent, opts)
        : parseNotesSection(normalizedContent, opts);
}

function Part4ContentInner({ setId = "", answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, content, getCorrectAnswerText, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, focusRange = null, pdfMode = false, }: Props) {
    const reviewProps = { showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix };
    const linearNotes = isCambridgeNoParserRange(setId);
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    const notesBadgeVariant = pdfMode ? ("pdf" as const) : ("outline" as const);
    const cellProps = {
        answers,
        updateAnswer,
        isCorrect,
        submitted,
        getCorrectAnswerText,
        ...reviewProps,
        pdfMode,
        badgeVariant: notesBadgeVariant,
    };
    if (!content) {
        return (<GenericPartContent partNumber={4} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText} {...reviewProps}/>);
    }
    if (isPart4ContentData(content)) {
        const { singleChoice, notes } = content;
        const scMin = Math.min(...singleChoice.questions.map((q) => q.qNum));
        const scMax = Math.max(...singleChoice.questions.map((q) => q.qNum));
        const notesBlanks = notes.sections.flatMap((s) => {
            if (s.nodes?.length) {
                const nums: number[] = [];
                for (const node of s.nodes) {
                    if (!("parts" in node)) continue;
                    for (const p of node.parts) {
                        if (p.type === "blank" && p.qNum < 99) nums.push(p.qNum);
                    }
                }
                return nums;
            }
            return (s.content ?? [])
                .map((p) => ("blank" in p ? p.blank : null))
                .filter((n): n is number => n !== null && n < 99);
        });
        const notesMin = notesBlanks.length > 0 ? Math.min(...notesBlanks) : 34;
        const notesMax = notesBlanks.length > 0 ? Math.max(...notesBlanks) : 40;
        const showMcq = sectionInFocus(scMin, scMax, focusRange);
        const showNotes = sectionInFocus(notesMin, notesMax, focusRange);
        if (!showMcq && !showNotes) return null;
        return (<>
        {showMcq ? (
        <QuestionBlockHeading startQ={scMin} endQ={scMax} className="mt-4" instruction={singleChoice.instruction} segmentIdPrefix={seg("single-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
          <SingleChoiceSection instruction={singleChoice.instruction} questions={singleChoice.questions} segmentIdPrefix={seg("single")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} radioNamePrefix="p4" getCorrectAnswerText={getCorrectAnswerText} instructionOutside title={singleChoice.title} titleSegmentId={seg("single-title")} {...reviewProps}/>
        </QuestionBlockHeading>
        ) : null}

        {showNotes ? (
        <QuestionBlockHeading startQ={notesMin} endQ={notesMax} className={showMcq ? "mt-8" : "mt-4"} instruction={notes.instruction} instructionSub={notes.instructionSub} segmentIdPrefix={seg("notes-inst")}>
          <section className={`w-full ${listeningSectionCardClass} px-5 py-4`}>
            {notes.title && (<p className={notesTitleCenteredClass}>
                <HighlightableSegment id={seg("notes-title")}>{notes.title}</HighlightableSegment>
              </p>)}
            {(function () {
                const parsedSections = notes.sections.map((section) =>
                    parsePart4Section(section, linearNotes, notes.bulletStyle),
                );
                return parsedSections.map((section, i) => (
                    <NotesStructuredRenderer
                        key={i}
                        section={section}
                        sectionIndex={i}
                        segmentIdPrefix={seg(`notes-sec-${i}`)}
                        isFirstSection={i === 0}
                        {...cellProps}
                        defaultWidth="w-[5.5rem]"
                        badgeVariant={notesBadgeVariant}
                        pdfMode={pdfMode}
                        compactInlineBlank
                    />
                ));
            })()}
          </section>
        </QuestionBlockHeading>
        ) : null}
      </>);
    }
    if (isNotesContent(content)) {
        const blanks = content.sections.flatMap((s) => {
            if (s.nodes?.length) {
                const nums: number[] = [];
                for (const node of s.nodes) {
                    if (!("parts" in node)) continue;
                    for (const p of node.parts) {
                        if (p.type === "blank" && p.qNum < 99) nums.push(p.qNum);
                    }
                }
                return nums;
            }
            return (s.content ?? [])
                .map((p) => ("blank" in p ? p.blank : null))
                .filter((n): n is number => n !== null && n < 99);
        });
        const minQ = blanks.length > 0 ? Math.min(...blanks) : 31;
        const maxQ = blanks.length > 0 ? Math.max(...blanks) : 40;
        if (!sectionInFocus(minQ, maxQ, focusRange)) return null;
        return (<QuestionBlockHeading startQ={minQ} endQ={maxQ} className="mt-4" instruction={content.instruction} instructionSub={content.instructionSub} segmentIdPrefix={seg("inst")}>
        <section className={`w-full ${listeningSectionCardClass} px-5 py-3`}>
          {content.title != null && content.title !== "" && (<p className={notesTitleCenteredClass}>
              <HighlightableSegment id={seg("title")}>{content.title}</HighlightableSegment>
            </p>)}
          {(function () {
                const parsedSections = content.sections.map((section) =>
                    parsePart4Section(section, linearNotes, content.bulletStyle),
                );
                return parsedSections.map((section, i) => (
                    <NotesStructuredRenderer
                        key={i}
                        section={section}
                        sectionIndex={i}
                        segmentIdPrefix={seg(`sec-${i}`)}
                        isFirstSection={i === 0}
                        {...cellProps}
                        defaultWidth="w-[5.5rem]"
                        badgeVariant={notesBadgeVariant}
                        pdfMode={pdfMode}
                        compactInlineBlank
                    />
                ));
            })()}
        </section>
      </QuestionBlockHeading>);
    }
    return (<GenericPartContent partNumber={4} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText} {...reviewProps}/>);
}
export const Part4Content = memo(Part4ContentInner);
