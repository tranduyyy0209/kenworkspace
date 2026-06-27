"use client";
import { memo } from "react";
import type { Part1CellPart, Part1TableContentData, Part1Table4ColContentData, Part1NotesContentData, Part1TablePlusNotesContentData, } from "@/lib/listening-part-content";
import { MatchingSection } from "./shared/MatchingSection";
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
import { NotesCellParts } from "./shared/NotesCellParts";
import { NotesStructuredRenderer } from "./shared/NotesStructuredRenderer";
import { IeltsQuestionIntro } from "@/components/ielts/IeltsQuestionIntro";
import { SingleChoiceSection } from "./shared/SingleChoiceSection";
import { QuestionBlockHeading } from "./shared/QuestionBlockHeading";
import { ieltsPlainInstructionsClass, listeningSectionCardClass } from "./shared/questionStyles";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
type Props = {
    setId?: string;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    segmentIdPrefix: string;
    content?: Part1TableContentData | Part1Table4ColContentData | Part1NotesContentData | Part1TablePlusNotesContentData | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    focusRange?: { from: number; to: number } | null;
    pdfMode?: boolean;
} & ListeningReviewExplanationProps;
function isTableContent(c: Props["content"]): c is Part1TableContentData {
    return (c != null &&
        typeof c === "object" &&
        "title" in c &&
        "rows" in c &&
        Array.isArray((c as Part1TableContentData).columns) &&
        (c as Part1TableContentData).columns.length === 3);
}
function isTable4ColContent(c: Props["content"]): c is Part1Table4ColContentData {
    return (c != null &&
        typeof c === "object" &&
        "title" in c &&
        "rows" in c &&
        Array.isArray((c as Part1Table4ColContentData).columns) &&
        (c as Part1Table4ColContentData).columns.length === 4);
}
function isPart1NotesContent(c: Props["content"]): c is Part1NotesContentData {
    return c != null && typeof c === "object" && "sections" in c && !("table" in c && (c as Part1TablePlusNotesContentData).table);
}
function part1BlankNums(section: Part1NotesContentData["sections"][number]): number[] {
    if (section.nodes?.length) {
        const nums: number[] = [];
        for (const node of section.nodes) {
            if (!("parts" in node)) continue;
            for (const p of node.parts) {
                if (p.type === "blank" && p.qNum < 99) nums.push(p.qNum);
            }
        }
        return nums;
    }
    return (section.content ?? [])
        .map((p) => ("blank" in p ? p.blank : null))
        .filter((n): n is number => n != null && n < 99);
}
function part1NotesSection(
    section: Part1NotesContentData["sections"][number],
    bulletStyle: Part1NotesContentData["bulletStyle"],
    linear: boolean,
): NotesSection {
    if (section.nodes?.length) {
        return {
            sectionTitle: section.title.trim() || undefined,
            bulletStyle,
            nodes: consolidateInlineBlankSuffixes(section.nodes),
        };
    }
    const raw = section.content ?? [];
    const normalizedContent = linear
        ? raw
        : raw.map((part) => {
              if (!("text" in part) || typeof part.text !== "string")
                  return part;
              const t = part.text
                  .replace(/^\n+/, "")
                  .replace(/\n{2,}/g, "\n");
              return { ...part, text: t };
          });
    const opts = {
        sectionTitle: section.title.trim() || undefined,
        keepDashBullet: false as const,
        bulletStyle: (bulletStyle ?? "default") as import("@/lib/listening-notes-schema").NotesBulletStyle,
    };
    return linear
        ? parseNotesSectionLinear(normalizedContent, opts)
        : parseNotesSection(normalizedContent, opts);
}
function isPart1TablePlusNotesContent(c: Props["content"]): c is Part1TablePlusNotesContentData {
    return c != null && typeof c === "object" && "table" in c && (c as Part1TablePlusNotesContentData).table != null;
}
function part1NameHasBlank(name: Part1CellPart[]): boolean {
    return name.some((p) => "blank" in p);
}
function getPart1NamePlaceText(row: { name: Part1CellPart[] }): string {
    if (row.name.length === 1 && "text" in row.name[0])
        return row.name[0].text.trim();
    return "";
}
function computePart1FirstColRowSpan(
    rows: Array<{ name: Part1CellPart[] }>,
): number[] {
    const firstColRowSpan: number[] = [];
    for (let i = 0; i < rows.length; i++) {
        if (part1NameHasBlank(rows[i].name)) {
            firstColRowSpan.push(1);
            continue;
        }
        const place = getPart1NamePlaceText(rows[i]);
        if (place === "" && i > 0) {
            firstColRowSpan.push(0);
        } else {
            let count = 1;
            const currentPlace =
                place || (i > 0 ? getPart1NamePlaceText(rows[i - 1]) : "");
            while (
                i + count < rows.length &&
                !part1NameHasBlank(rows[i + count].name) &&
                (getPart1NamePlaceText(rows[i + count]) === "" ||
                    getPart1NamePlaceText(rows[i + count]) === currentPlace)
            ) {
                count++;
            }
            firstColRowSpan.push(count);
        }
    }
    return firstColRowSpan;
}
function Part1ContentInner({ setId = "", answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, content, getCorrectAnswerText, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, focusRange = null, pdfMode = false, }: Props) {
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    const reviewProps = {
        showExplanation,
        getPreloadedExplanation,
        getDetailedExplanation,
        onJumpToEvidence,
        reviewedStoragePrefix,
    };
    const cellProps = { answers, updateAnswer, isCorrect, submitted, getCorrectAnswerText };
    const linearNotes = isCambridgeNoParserRange(setId);
    const notesBadgeVariant = pdfMode ? ("pdf" as const) : ("outline" as const);
    const notesCellProps = {
        ...cellProps,
        showExplanation,
        getPreloadedExplanation,
        getDetailedExplanation,
        onJumpToEvidence,
        reviewedStoragePrefix,
        pdfMode,
        badgeVariant: notesBadgeVariant,
        ...(linearNotes ? { simpleLineBreaks: true as const } : {}),
    };
    if (!content) {
        return (<GenericPartContent partNumber={1} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText} {...reviewProps}/>);
    }
    if (isTableContent(content)) {
        const [col1, col2, col3] = content.columns;
        const blanks = content.rows.flatMap((r) => [...r.name, ...r.costs, ...r.notes].map((p) => ("blank" in p ? p.blank : null)).filter((n): n is number => n != null && n < 99));
        const minQ = blanks.length ? Math.min(...blanks) : 1;
        const maxQ = blanks.length ? Math.max(...blanks) : 10;
        if (!sectionInFocus(minQ, maxQ, focusRange)) return null;
        return (<>
        <IeltsQuestionIntro qStart={minQ} qEnd={maxQ} instruction={content.instruction} instructionSub={content.instructionSub} segmentIdPrefix={seg("inst")} />
        <section className={`mt-2 overflow-x-auto ${listeningSectionCardClass}`}>
          {content.columns.join(" / ") !== (content.title || "").trim() && content.title ? (<p className="border-b border-zinc-200 px-4 py-3 text-center text-base font-bold uppercase tracking-wide text-zinc-900 dark:border-zinc-700 dark:text-zinc-100">
              <HighlightableSegment id={seg("title")}>{content.title}</HighlightableSegment>
            </p>) : null}
          <table className="w-full min-w-[520px] border-collapse text-base text-zinc-800 dark:text-zinc-100">
            <thead>
              <tr className="border-b border-zinc-300 bg-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/80">
                <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col1}</th>
                <th className={`px-4 py-2.5 text-left font-semibold${col3 ? " border-r border-zinc-300 dark:border-zinc-700" : ""}`}>{col2}</th>
                {col3 ? <th className="px-4 py-2.5 text-left font-semibold">{col3}</th> : null}
              </tr>
            </thead>
            <tbody>
              {content.rows.map((row, ri) => (<tr key={ri} className="border-b border-zinc-200 dark:border-zinc-800 last:border-b-0">
                  <td className="border-r border-zinc-200 px-4 py-2.5 align-top font-semibold text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                    <NotesCellParts parts={row.name} segmentIdPrefix={seg(`t3-r${ri}-name`)} {...notesCellProps}/>
                  </td>
                  <td className={`px-4 py-2.5 align-top dark:border-zinc-800${col3 ? " border-r border-zinc-200" : ""}`}>
                    <NotesCellParts parts={row.costs} segmentIdPrefix={seg(`t3-r${ri}-costs`)} {...notesCellProps}/>
                  </td>
                  {col3 ? <td className="px-4 py-2.5 align-top">
                    <NotesCellParts parts={row.notes} segmentIdPrefix={seg(`t3-r${ri}-notes`)} {...notesCellProps}/>
                  </td> : null}
                </tr>))}
            </tbody>
          </table>
        </section>
      </>);
    }
    if (isTable4ColContent(content)) {
        const [col1, col2, col3, col4] = content.columns;
        const blanks = content.rows.flatMap((r) => [...r.name, ...r.location, ...r.reason, ...r.other].map((p) => ("blank" in p ? p.blank : null)).filter((n): n is number => n != null && n < 99));
        const minQ = blanks.length ? Math.min(...blanks) : 1;
        const maxQ = blanks.length ? Math.max(...blanks) : 10;
        if (!sectionInFocus(minQ, maxQ, focusRange)) return null;
        return (<>
        <IeltsQuestionIntro qStart={minQ} qEnd={maxQ} instruction={content.instruction} instructionSub={content.instructionSub} segmentIdPrefix={seg("inst")} />
        <section className={`mt-2 overflow-x-auto ${listeningSectionCardClass}`}>
          {content.columns.join(" / ") !== (content.title || "").trim() && content.title ? (<p className="border-b border-zinc-200 px-4 py-3 text-center text-base font-bold uppercase tracking-wide text-zinc-900 dark:border-zinc-700 dark:text-zinc-100">
              <HighlightableSegment id={seg("title")}>{content.title}</HighlightableSegment>
            </p>) : null}
          <table className="w-full min-w-[640px] border-collapse text-base text-zinc-800 dark:text-zinc-100">
            <thead>
              <tr className="border-b border-zinc-300 bg-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/80">
                <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col1}</th>
                <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col2}</th>
                <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col3}</th>
                <th className="px-4 py-2.5 text-left font-semibold">{col4}</th>
              </tr>
            </thead>
            <tbody>
              {content.rows.map((row, ri) => (<tr key={ri} className="border-b border-zinc-200 dark:border-zinc-800 last:border-b-0">
                  <td className="border-r border-zinc-200 px-4 py-2.5 align-top font-semibold text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                    <NotesCellParts parts={row.name} segmentIdPrefix={seg(`t4-r${ri}-name`)} {...notesCellProps}/>
                  </td>
                  <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                    <NotesCellParts parts={row.location} segmentIdPrefix={seg(`t4-r${ri}-loc`)} {...notesCellProps}/>
                  </td>
                  <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                    <NotesCellParts parts={row.reason} segmentIdPrefix={seg(`t4-r${ri}-reason`)} {...notesCellProps}/>
                  </td>
                  <td className="px-4 py-2.5 align-top">
                    <NotesCellParts parts={row.other} segmentIdPrefix={seg(`t4-r${ri}-other`)} {...notesCellProps}/>
                  </td>
                </tr>))}
            </tbody>
          </table>
        </section>
      </>);
    }
    if (isPart1TablePlusNotesContent(content)) {
        const { table, sections = [], matching } = content;
        const colCount = table?.columns?.length ?? 3;
        const is4Col = colCount === 4;
        const minBlank = (parts: Part1CellPart[]): number => Math.min(...parts.map((p) => ("blank" in p ? p.blank : 99)).filter((n) => n < 99), 99);
        const minFromTable = (): number => {
            if (!table)
                return 99;
            let m = 99;
            for (const row of table.rows) {
                for (const key of ["name", "costs", "notes", "location", "reason", "other"] as const) {
                    const cell = (row as Record<string, Part1CellPart[]>)[key];
                    if (cell)
                        m = Math.min(m, minBlank(cell));
                }
            }
            return m;
        };
        const maxFromTable = (): number => {
            if (!table)
                return 0;
            let m = 0;
            for (const row of table.rows) {
                for (const key of ["name", "costs", "notes", "location", "reason", "other"] as const) {
                    const cell = (row as Record<string, Part1CellPart[]>)[key];
                    if (Array.isArray(cell)) {
                        const blanks = cell.map((p) => ("blank" in p ? p.blank : 0)).filter((n) => n > 0);
                        if (blanks.length)
                            m = Math.max(m, ...blanks);
                    }
                }
            }
            return m;
        };
        const sectionBlanks = () => sections.flatMap((s) => s.content.map((p) => ("blank" in p ? p.blank : null)).filter((n): n is number => n !== null && n > 0));
        const minFromSections = (): number => {
            const blanks = sectionBlanks();
            return blanks.length === 0 ? 99 : Math.min(...blanks);
        };
        const maxFromSections = (): number => {
            const blanks = sectionBlanks();
            return blanks.length === 0 ? 0 : Math.max(...blanks);
        };
        const minFromMatching = (): number => matching ? Math.min(...matching.items.map((i) => i.qNum)) : 99;
        const maxFromMatching = (): number => matching ? Math.max(...matching.items.map((i) => i.qNum)) : 0;
        const parts: {
            minQ: number;
            maxQ: number;
            el: React.ReactNode;
        }[] = [];
        if (sections.length > 0) {
            const minS = minFromSections();
            const maxS = maxFromSections();
            parts.push({
                minQ: minS,
                maxQ: maxS,
                el: (<div key="notes" className="mt-2">
            <IeltsQuestionIntro qStart={minS} qEnd={maxS} instruction={content.instruction} instructionSub={content.instructionSub} segmentIdPrefix={seg("notes-inst")} />
            <div className={`mt-2 ${listeningSectionCardClass} px-5 py-4`}>
              {sections.map((section, i) => (
                        <NotesStructuredRenderer
                            key={i}
                            section={part1NotesSection(
                                section,
                                undefined,
                                linearNotes,
                            )}
                            sectionIndex={i}
                            segmentIdPrefix={seg(`sec-${i}`)}
                            isFirstSection={i === 0}
                            defaultWidth="min-w-[6.5rem]"
                            badgeVariant={notesBadgeVariant}
                            pdfMode={pdfMode}
                            {...cellProps}
                        />
                    ))}
            </div>
          </div>),
            });
        }
        if (table) {
            const tableMin = minFromTable();
            const tableMax = maxFromTable();
            parts.push({
                minQ: tableMin,
                maxQ: tableMax,
                el: (<div key="table" className="mt-8">
            <IeltsQuestionIntro qStart={tableMin} qEnd={tableMax} instruction="Complete the table below." instructionSub={content.tableInstructionSub ?? content.instructionSub} segmentIdPrefix={seg("table-inst")} />
            <div className={`mt-2 overflow-x-auto ${listeningSectionCardClass}`}>
            {(() => {
                        const titleRedundant = table.title && table.columns.join(" / ") === table.title.trim();
                        if (table.title && !titleRedundant) {
                            return (<p className="border-b border-zinc-200 px-4 py-3 text-center text-base font-bold uppercase tracking-wide text-zinc-900 dark:border-zinc-700 dark:text-zinc-100">
                    <HighlightableSegment id={seg("title")}>{table.title}</HighlightableSegment>
                  </p>);
                        }
                        return null;
                    })()}
            <table className={`w-full border-collapse text-base text-zinc-800 dark:text-zinc-100 ${is4Col ? "min-w-[640px]" : "min-w-[520px]"}`}>
              <thead>
                <tr className="border-b border-zinc-300 bg-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/80">
                  {table.columns.map((col, i) => (<th key={i} className={`px-4 py-2.5 text-left font-semibold dark:border-zinc-700 ${i < colCount - 1 ? "border-r border-zinc-300" : ""}`}>{col}</th>))}
                </tr>
              </thead>
              <tbody>
                {(() => {
                        const rows = table.rows;
                        const firstColRowSpan = computePart1FirstColRowSpan(rows);
                        return rows.map((row, ri) => (<tr key={ri} className="border-b border-zinc-200 dark:border-zinc-800 last:border-b-0">
                      {is4Col && "location" in row ? (<>
                          {firstColRowSpan[ri] > 0 && (<td rowSpan={firstColRowSpan[ri]} className="border-r border-zinc-200 px-4 py-2.5 align-top font-semibold text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                              <NotesCellParts parts={row.name} segmentIdPrefix={seg(`t-r${ri}-name`)} {...notesCellProps}/>
                            </td>)}
                          <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                            <NotesCellParts parts={row.location} segmentIdPrefix={seg(`t-r${ri}-loc`)} {...notesCellProps}/>
                          </td>
                          <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                            <NotesCellParts parts={row.reason} segmentIdPrefix={seg(`t-r${ri}-reason`)} {...notesCellProps}/>
                          </td>
                          <td className="px-4 py-2.5 align-top">
                            <NotesCellParts parts={row.other} segmentIdPrefix={seg(`t-r${ri}-other`)} {...notesCellProps}/>
                          </td>
                        </>) : (<>
                          {firstColRowSpan[ri] > 0 && (<td rowSpan={firstColRowSpan[ri]} className="border-r border-zinc-200 px-4 py-2.5 align-top font-semibold text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                              <NotesCellParts parts={row.name} segmentIdPrefix={seg(`t-r${ri}-name`)} {...notesCellProps}/>
                            </td>)}
                          <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                            <NotesCellParts parts={"costs" in row ? row.costs : row.location} segmentIdPrefix={seg(`t-r${ri}-c2`)} {...notesCellProps}/>
                          </td>
                          <td className="px-4 py-2.5 align-top">
                            <NotesCellParts parts={((row as {
                                notes?: Part1CellPart[];
                            }).notes ?? []) as Part1CellPart[]} segmentIdPrefix={seg(`t-r${ri}-c3`)} {...notesCellProps}/>
                          </td>
                        </>)}
                    </tr>));
                    })()}
              </tbody>
            </table>
            </div>
          </div>),
            });
        }
        if (matching)
            parts.push({
                minQ: minFromMatching(),
                maxQ: maxFromMatching(),
                el: (<div key="match" className="mt-5">
            <MatchingSection instruction={matching.instruction} title={matching.title} options={matching.options} items={matching.items.map((i) => ({ qNum: i.qNum, label: i.text }))} segmentIdPrefix={seg("match")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} getCorrectAnswerText={getCorrectAnswerText} optionsPlainList={matching.optionsPlainList} {...reviewProps}/>
          </div>),
            });
        const visibleParts = focusRange
            ? parts.filter((p) => sectionInFocus(p.minQ, p.maxQ, focusRange))
            : parts;
        if (visibleParts.length === 0) return null;
        visibleParts.sort((a, b) => a.minQ - b.minQ);
        return <>{visibleParts.map((p) => p.el)}</>;
    }
    if (isPart1NotesContent(content)) {
        const blanks = content.sections.flatMap((s) => part1BlankNums(s));
        const mcq = content.singleChoice;
        const mcqNums = mcq?.questions.map((q) => q.qNum) ?? [];
        const allNums = [...mcqNums, ...blanks];
        const minQ = allNums.length > 0 ? Math.min(...allNums) : 1;
        const maxQ = allNums.length > 0 ? Math.max(...allNums) : 10;
        const parsedSections = content.sections.map((section) =>
            part1NotesSection(section, content.bulletStyle, linearNotes),
        );
        const notesMin = blanks.length > 0 ? Math.min(...blanks) : maxQ + 1;
        const showMcq =
            Boolean(mcq?.questions.length) &&
            sectionInFocus(
                Math.min(...mcqNums),
                Math.max(...mcqNums),
                focusRange,
            );
        const showNotes =
            blanks.length > 0 &&
            sectionInFocus(
                Math.min(...blanks),
                Math.max(...blanks),
                focusRange,
            );
        if (focusRange && !showMcq && !showNotes) return null;
        return (<>
        {showMcq && mcq ? (
            <QuestionBlockHeading
                startQ={Math.min(...mcqNums)}
                endQ={Math.max(...mcqNums)}
                instruction={mcq.instruction}
                segmentIdPrefix={seg("mcq-inst")}
                instructionsClassName={ieltsPlainInstructionsClass}
            >
                <SingleChoiceSection
                    instruction={mcq.instruction}
                    questions={mcq.questions}
                    segmentIdPrefix={seg("mcq")}
                    answers={answers}
                    updateAnswer={updateAnswer}
                    isCorrect={isCorrect}
                    submitted={submitted}
                    radioNamePrefix="p1"
                    getCorrectAnswerText={getCorrectAnswerText}
                    instructionOutside
                    showExplanation={showExplanation}
                    getPreloadedExplanation={getPreloadedExplanation}
                    getDetailedExplanation={getDetailedExplanation}
                    onJumpToEvidence={onJumpToEvidence}
                    reviewedStoragePrefix={reviewedStoragePrefix}
                />
            </QuestionBlockHeading>
        ) : null}
        {showNotes ? (
            <>
                <IeltsQuestionIntro
                    qStart={notesMin}
                    qEnd={Math.max(...blanks)}
                    instruction={content.instruction}
                    instructionSub={content.instructionSub}
                    segmentIdPrefix={seg("inst")}
                />
                <section className={`mt-2 ${listeningSectionCardClass} px-5 py-4`}>
                    {parsedSections.map((section, i) => (
                        <NotesStructuredRenderer
                            key={i}
                            section={section}
                            sectionIndex={i}
                            segmentIdPrefix={seg(`sec-${i}`)}
                            isFirstSection={i === 0}
                            {...cellProps}
                            defaultWidth="min-w-[7rem]"
                            badgeVariant={notesBadgeVariant}
                            pdfMode={pdfMode}
                        />
                    ))}
                </section>
            </>
        ) : !mcq ? (
            <IeltsQuestionIntro
                qStart={minQ}
                qEnd={maxQ}
                instruction={content.instruction}
                instructionSub={content.instructionSub}
                segmentIdPrefix={seg("inst")}
            />
        ) : null}
      </>);
    }
    return (<GenericPartContent partNumber={1} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText}/>);
}
export const Part1Content = memo(Part1ContentInner);
