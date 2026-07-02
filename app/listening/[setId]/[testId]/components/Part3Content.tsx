"use client";
import React, { memo } from "react";
import type { Part3ContentData } from "@/lib/listening-part-content";
import { isCambridgeNoParserRange } from "@/lib/cambridge-no-parser";
import { sectionInFocus } from "@/lib/listening-practice-sections";
import { HighlightableSegment } from "./HighlightContext";
import { GenericPartContent } from "./GenericPartContent";
import { ChooseTwoSection } from "./shared/ChooseTwoSection";
import { SingleChoiceSection } from "./shared/SingleChoiceSection";
import { MatchingSection } from "./shared/MatchingSection";
import { NotesCellParts } from "./shared/NotesCellParts";
import { QuestionBlockHeading } from "./shared/QuestionBlockHeading";
import { ieltsPlainInstructionsClass, listeningSectionCardClass, notesContentClass, notesSectionGapClass, notesSubtitleClass, notesTitleCenteredClass } from "./shared/questionStyles";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
type Props = {
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getChooseTwoSelection: (primaryQ: number, secondaryQ?: number) => string[];
    toggleChooseTwo: (primaryQ: number, secondaryQ: number, letter: string) => void;
    segmentIdPrefix: string;
    setId?: string;
    content?: Part3ContentData | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    focusRange?: { from: number; to: number } | null;
} & ListeningReviewExplanationProps;
function Part3ContentInner(props: Props) {
    const { setId = "", answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, content, getCorrectAnswerText, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, focusRange = null } = props;
    const reviewProps = { showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix };
    const notesCellExtra = isCambridgeNoParserRange(setId)
        ? { simpleLineBreaks: true as const }
        : {};
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    if (!content) {
        return (<GenericPartContent partNumber={3} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText} {...reviewProps}/>);
    }
    const { chooseTwoBlocks, singleChoice, matching, matchingRole, notesCompletion, timetableCompletion } = content;
    const cellProps = { ...reviewProps, answers, updateAnswer, isCorrect, submitted, getCorrectAnswerText };
    const notesBlanks = (notes: typeof notesCompletion) => notes
        ? notes.sections.flatMap((s) => s.content.map((p) => ("blank" in p ? p.blank : null)).filter((n): n is number => n !== null && n < 99))
        : [];
    const minFromNotes = (notes: typeof notesCompletion) => {
        const b = notesBlanks(notes);
        return b.length === 0 ? 99 : Math.min(...b);
    };
    const maxFromNotes = (notes: typeof notesCompletion) => {
        const b = notesBlanks(notes);
        return b.length === 0 ? 0 : Math.max(...b);
    };
    const sections: {
        minQ: number;
        maxQ: number;
        el: React.ReactNode;
        key: string;
    }[] = [];
    if (notesCompletion) {
        const minQ = minFromNotes(notesCompletion);
        const maxQ = maxFromNotes(notesCompletion);
        sections.push({
            minQ,
            maxQ,
            key: "notes",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={notesCompletion.instruction} instructionSub={notesCompletion.instructionSub} segmentIdPrefix={seg("notes-inst")}>
          <section className={`${listeningSectionCardClass} px-5 py-4`}>
            {notesCompletion.imageUrl && (<figure className="mb-4">
                <img src={notesCompletion.imageUrl} alt="Diagram for labelling" className="max-h-[520px] w-full rounded border border-zinc-200 object-contain dark:border-zinc-700"/>
              </figure>)}
            {notesCompletion.sections.map((section, i) => {
                    const titleLines = section.title ? section.title.split(/\n/) : [];
                    const mainTitle = titleLines[0]?.trim() ?? "";
                    const subtitle = titleLines.slice(1).map((l) => l.trim()).filter(Boolean).join(" ");
                    return (<div key={i} className={i > 0 ? notesSectionGapClass : ""}>
                {mainTitle ? (<>
                    <p className={`${notesTitleCenteredClass} ${i === 0 ? "mb-0.5" : "mb-1"}`}>
                      <HighlightableSegment id={seg(`notes-sec-${i}`)}>{mainTitle}</HighlightableSegment>
                    </p>
                    {subtitle ? (<p className={notesSubtitleClass}>
                        <HighlightableSegment id={seg(`notes-sec-${i}-sub`)}>{subtitle}</HighlightableSegment>
                      </p>) : null}
                  </>) : null}
                <div className={section.title ? "mt-2 " + notesContentClass : notesContentClass}>
                  <NotesCellParts parts={section.content} segmentIdPrefix={seg(`notes-sec-${i}-content`)} defaultWidth="min-w-[6.5rem]" badgeVariant="outline" {...cellProps} {...notesCellExtra}/>
                </div>
              </div>);
                })}
          </section>
        </QuestionBlockHeading>),
        });
    }
    chooseTwoBlocks?.forEach((block, i) => {
        const minQ = Math.min(...block.qNums);
        const maxQ = Math.max(...block.qNums);
        sections.push({
            minQ,
            maxQ,
            key: `ct2-${i}`,
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={block.instruction} segmentIdPrefix={seg(`ct2-${i}-inst`)} instructionsClassName={ieltsPlainInstructionsClass}>
        <ChooseTwoSection key={i} block={block} segmentIdPrefix={seg("ct2")} isCorrect={isCorrect} submitted={submitted} getChooseTwoSelection={props.getChooseTwoSelection} toggleChooseTwo={props.toggleChooseTwo} getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
    });
    if (singleChoice && singleChoice.questions.length > 0) {
        const qNums = singleChoice.questions.map((q) => q.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "single",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={singleChoice.instruction} segmentIdPrefix={seg("single-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
        <SingleChoiceSection instruction={singleChoice.instruction} title={singleChoice.title} questions={singleChoice.questions} segmentIdPrefix={seg("single")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} radioNamePrefix="p3" getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
    }
    if (timetableCompletion) {
        const blankNums: number[] = [];
        timetableCompletion.rows.forEach(row => {
            [row.morning, row.afternoon].forEach(cell => {
                if (Array.isArray(cell)) cell.forEach(p => { if ("blank" in p) blankNums.push(p.blank); });
            });
        });
        const minQ = Math.min(...blankNums);
        const maxQ = Math.max(...blankNums);
        const renderCell = (cell: typeof timetableCompletion.rows[0]["morning"]) => {
            if (cell === "x") return <span className="text-zinc-400 dark:text-zinc-500">—</span>;
            return (<span className="inline-flex flex-wrap items-center gap-1">
                {cell.map((p, pi) => {
                    if ("text" in p) return <span key={pi}>{p.text}</span>;
                    const qn = p.blank;
                    const val = answers[qn] ?? "";
                    const correct = isCorrect(qn);
                    const selectBorder = !submitted ? "border-zinc-400 dark:border-zinc-500" : correct === true ? "border-green-500" : correct === false ? "border-red-500" : "border-zinc-400";
                    return (<span key={pi} className="inline-flex items-center gap-0.5">
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">{qn}</span>
                        <select
                            value={val}
                            disabled={submitted}
                            onChange={e => updateAnswer(qn, e.target.value)}
                            className={`rounded border ${selectBorder} bg-white dark:bg-zinc-800 px-1 py-0.5 text-sm focus:outline-none focus:ring-1 focus:ring-sky-500`}
                        >
                            <option value=""></option>
                            {timetableCompletion.options.map(opt => (
                                <option key={opt.letter} value={opt.letter}>{opt.letter}</option>
                            ))}
                        </select>
                        {submitted && correct === false && getCorrectAnswerText && (
                            <span className="text-xs font-semibold text-green-600 dark:text-green-400">{getCorrectAnswerText(qn)}</span>
                        )}
                    </span>);
                })}
            </span>);
        };
        sections.push({
            minQ,
            maxQ,
            key: "timetable",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={timetableCompletion.instruction} instructionSub={timetableCompletion.instructionSub} segmentIdPrefix={seg("timetable-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
                <section className={`${listeningSectionCardClass} px-5 py-4`}>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm border-collapse">
                            <thead>
                                <tr className="border-b border-zinc-300 dark:border-zinc-600">
                                    <th className="py-2 pr-4 text-left font-semibold">Day</th>
                                    <th className="py-2 px-4 text-left font-semibold border-l border-zinc-300 dark:border-zinc-600">{timetableCompletion.headers[0]}</th>
                                    <th className="py-2 pl-4 text-left font-semibold border-l border-zinc-300 dark:border-zinc-600">{timetableCompletion.headers[1]}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {timetableCompletion.rows.map((row, ri) => (
                                    <tr key={ri} className="border-b border-zinc-200 dark:border-zinc-700 last:border-0">
                                        <td className="py-2.5 pr-4 font-medium whitespace-nowrap">{row.day}</td>
                                        <td className="py-2.5 px-4 border-l border-zinc-200 dark:border-zinc-700">{renderCell(row.morning)}</td>
                                        <td className="py-2.5 pl-4 border-l border-zinc-200 dark:border-zinc-700">{renderCell(row.afternoon)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
                        {timetableCompletion.options.map(opt => (
                            <div key={opt.letter} className="flex gap-2">
                                <span className="font-semibold w-5 shrink-0">{opt.letter}</span>
                                <span>{opt.text}</span>
                            </div>
                        ))}
                    </div>
                </section>
            </QuestionBlockHeading>),
        });
    }
    if (matching) {
        const qNums = matching.items.map((i) => i.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "match",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={matching.instruction} instructionSub={matching.instructionSub} segmentIdPrefix={seg("match-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
        <MatchingSection instruction={matching.instruction} title={matching.title} optionsHeading={matching.optionsHeading} itemsHeading={matching.itemsHeading} itemsBullet={matching.itemsBullet} sideBySide={matching.sideBySide} optionsOnLeft={matching.optionsOnLeft} options={matching.options} items={matching.items.map((i) => ({ qNum: i.qNum, label: i.text }))} segmentIdPrefix={seg("match")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} getCorrectAnswerText={getCorrectAnswerText} optionsPlainList={matching.optionsPlainList} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
    }
    if (matchingRole) {
        const matchingQSet = new Set(matching?.items.map((i) => i.qNum) ?? []);
        const roleItems = matchingRole.items.filter((i) => !matchingQSet.has(i.qNum));
        if (roleItems.length > 0) {
            const qNums = roleItems.map((i) => i.qNum);
            const minQ = Math.min(...qNums);
            const maxQ = Math.max(...qNums);
            sections.push({
                minQ,
                maxQ,
                key: "matchrole",
                el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={matchingRole.instruction} instructionSub={matchingRole.instructionSub} segmentIdPrefix={seg("matchrole-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
            <MatchingSection instruction={matchingRole.instruction} title={matchingRole.title} optionsHeading={matchingRole.optionsHeading} itemsHeading={matchingRole.itemsHeading} itemsBullet={matchingRole.itemsBullet} sideBySide={matchingRole.sideBySide} optionsOnLeft={matchingRole.optionsOnLeft} options={matchingRole.options} items={roleItems.map((i) => ({ qNum: i.qNum, label: i.text }))} segmentIdPrefix={seg("matchrole")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
            </QuestionBlockHeading>),
            });
        }
    }
    sections.sort((a, b) => a.minQ - b.minQ);
    const visibleSections = focusRange
        ? sections.filter((s) => sectionInFocus(s.minQ, s.maxQ, focusRange))
        : sections;
    if (visibleSections.length === 0) return null;
    return (<div className="space-y-0 text-base text-zinc-800 dark:text-zinc-100">
      {visibleSections.map((s, idx) => (<div key={s.key} className={idx === 0 ? "mt-4" : "mt-8"}>
          {s.el}
        </div>))}
    </div>);
}
export const Part3Content = memo(Part3ContentInner);
