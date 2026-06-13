"use client";
import React, { memo } from "react";
import type { Part2ContentData } from "@/lib/listening-part-content";
import { isCambridgeNoParserRange } from "@/lib/cambridge-no-parser";
import { sectionInFocus } from "@/lib/listening-practice-sections";
import { HighlightableSegment } from "./HighlightContext";
import { GenericPartContent } from "./GenericPartContent";
import { ChooseTwoSection } from "./shared/ChooseTwoSection";
import { SingleChoiceSection } from "./shared/SingleChoiceSection";
import { MatchingSection } from "./shared/MatchingSection";
import { NotesCellParts } from "./shared/NotesCellParts";
import { QBadge } from "./shared/QBadge";
import { ListeningAnswerFeedback } from "@/components/listening/listening-answer-feedback";
import { QuestionBlockHeading } from "./shared/QuestionBlockHeading";
import { ieltsPlainInstructionsClass, listeningSectionCardClass, notesContentClass, notesSectionGapClass, notesSubtitleClass, notesTitleCenteredClass, selectClass } from "./shared/questionStyles";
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
    content?: Part2ContentData | null;
    getCorrectAnswerText?: (qNum: number) => string | null;
    focusRange?: { from: number; to: number } | null;
} & ListeningReviewExplanationProps;
function Part2ContentInner(props: Props) {
    const { setId = "", answers, updateAnswer, isCorrect, submitted, segmentIdPrefix, content, getCorrectAnswerText, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, focusRange = null } = props;
    const reviewProps = { showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix };
    const notesCellExtra = isCambridgeNoParserRange(setId)
        ? { simpleLineBreaks: true as const }
        : {};
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    if (!content) {
        return (<GenericPartContent partNumber={2} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} segmentIdPrefix={segmentIdPrefix} getCorrectAnswerText={getCorrectAnswerText} {...reviewProps}/>);
    }
    const { chooseTwoBlocks, matching, matchingRole, singleChoice, mapLabeling, notesCompletion, tableCompletion } = content;
    const cellProps = { answers, updateAnswer, isCorrect, submitted, getCorrectAnswerText, ...reviewProps };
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
    const tableBlanks = (t: typeof tableCompletion) => t
        ? t.rows.flatMap((row) => [...row.name, ...row.costs, ...row.notes]
            .map((p) => ("blank" in p ? p.blank : null))
            .filter((n): n is number => n != null && n < 99))
        : [];
    const minFromTable = (t: typeof tableCompletion) => {
        const b = tableBlanks(t);
        return b.length === 0 ? 99 : Math.min(...b);
    };
    const maxFromTable = (t: typeof tableCompletion) => {
        const b = tableBlanks(t);
        return b.length === 0 ? 0 : Math.max(...b);
    };
    const sections: {
        minQ: number;
        maxQ: number;
        el: React.ReactNode;
        key: string;
    }[] = [];
    if (tableCompletion) {
        const minQ = minFromTable(tableCompletion);
        const maxQ = maxFromTable(tableCompletion);
        const [col1, col2, col3] = tableCompletion.columns;
        sections.push({
            minQ,
            maxQ,
            key: "table",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={tableCompletion.instruction} instructionSub={tableCompletion.instructionSub} segmentIdPrefix={seg("table-inst")}>
          <section className={`overflow-x-auto ${listeningSectionCardClass}`}>
              {(() => {
                    const titleRedundant = tableCompletion.columns.join(" / ") === tableCompletion.title.trim();
                    if (!titleRedundant) {
                        return (<p className="border-b border-zinc-200 px-4 py-3 text-center text-base font-bold uppercase tracking-wide text-zinc-900 dark:border-zinc-700 dark:text-zinc-100">
                      <HighlightableSegment id={seg("table-title")}>{tableCompletion.title}</HighlightableSegment>
                    </p>);
                    }
                    return null;
                })()}
              <table className="w-full min-w-[520px] border-collapse text-base text-zinc-800 dark:text-zinc-100">
                <thead>
                  <tr className="border-b border-zinc-300 bg-zinc-200/80 dark:border-zinc-700 dark:bg-zinc-800/80">
                    <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col1}</th>
                    <th className="border-r border-zinc-300 px-4 py-2.5 text-left font-semibold dark:border-zinc-700">{col2}</th>
                    <th className="px-4 py-2.5 text-left font-semibold">{col3}</th>
                  </tr>
                </thead>
                <tbody>
                  {tableCompletion.rows.map((row, ri) => (<tr key={ri} className="border-b border-zinc-200 dark:border-zinc-800 last:border-b-0">
                      <td className="border-r border-zinc-200 px-4 py-2.5 align-top font-semibold text-zinc-800 dark:border-zinc-800 dark:text-zinc-100">
                        <NotesCellParts parts={row.name} segmentIdPrefix={seg(`table-r${ri}-name`)} badgeVariant="outline" {...cellProps}/>
                      </td>
                      <td className="border-r border-zinc-200 px-4 py-2.5 align-top dark:border-zinc-800">
                        <NotesCellParts parts={row.costs} segmentIdPrefix={seg(`table-r${ri}-costs`)} badgeVariant="outline" {...cellProps}/>
                      </td>
                      <td className="px-4 py-2.5 align-top">
                        <NotesCellParts parts={row.notes} segmentIdPrefix={seg(`table-r${ri}-notes`)} badgeVariant="outline" {...cellProps}/>
                      </td>
                    </tr>))}
                </tbody>
              </table>
          </section>
        </QuestionBlockHeading>),
        });
    }
    if (notesCompletion) {
        const minQ = minFromNotes(notesCompletion);
        const maxQ = maxFromNotes(notesCompletion);
        sections.push({
            minQ,
            maxQ,
            key: "notes",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={notesCompletion.instruction} instructionSub={notesCompletion.instructionSub} segmentIdPrefix={seg("notes-inst")}>
          <section className={`${listeningSectionCardClass} px-5 py-4`}>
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
                  <NotesCellParts parts={section.content} segmentIdPrefix={seg(`notes-sec-${i}-content`)} defaultWidth="min-w-[6.5rem]" badgeVariant="outline" bulletChar="•" {...cellProps} {...notesCellExtra}/>
                </div>
              </div>);
                })}
          </section>
        </QuestionBlockHeading>),
        });
    }
    if (matchingRole) {
        const qNums = matchingRole.items.map((i) => i.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "matchrole",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={matchingRole.instruction} instructionSub={matchingRole.instructionSub} segmentIdPrefix={seg("matchrole-inst")}>
        <MatchingSection instruction={matchingRole.instruction} title={matchingRole.title} optionsHeading={matchingRole.optionsHeading} itemsHeading={matchingRole.itemsHeading} itemsBullet={matchingRole.itemsBullet} sideBySide={matchingRole.sideBySide} optionsOnLeft={matchingRole.optionsOnLeft} options={matchingRole.options} items={matchingRole.items.map((i) => ({ qNum: i.qNum, label: i.text }))} segmentIdPrefix={seg("matchrole")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
    }
    if (mapLabeling) {
        const qNums = mapLabeling.labels.map((l) => l.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "map",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={mapLabeling.instruction} segmentIdPrefix={seg("map-inst")}>
        <section key="map" className={listeningSectionCardClass}>
          {mapLabeling.imageUrl && (<figure className="mb-4">
              <img src={mapLabeling.imageUrl} alt="Map for labelling" className="max-h-[420px] w-full rounded border border-zinc-200 object-contain dark:border-zinc-700"/>
            </figure>)}
          <ul className="space-y-2">
            {[...mapLabeling.labels].sort((a, b) => a.qNum - b.qNum).map(({ qNum, text }) => {
                    const correct = isCorrect(qNum);
                    const correctText =
                        submitted && correct === false && getCorrectAnswerText
                            ? getCorrectAnswerText(qNum)
                            : null;
                    return (<li key={qNum} className="flex flex-col gap-1" data-question-number={qNum}>
                  <div className="flex flex-wrap items-center gap-2">
                  <QBadge qNum={qNum} correct={correct} variant="border"/>
                  <span className="text-zinc-700 dark:text-zinc-300">
                    <HighlightableSegment id={seg(`map-q${qNum}`)}>{text}</HighlightableSegment>
                  </span>
                  <select value={answers[qNum] ?? ""} onChange={(e) => updateAnswer(qNum, e.target.value)} disabled={submitted} className={selectClass(correct)}>
                    <option value="">—</option>
                    {mapLabeling.letters.map((L) => (<option key={L} value={L}>{L}</option>))}
                  </select>
                  </div>
                  {submitted && correct !== null ? (
                    <ListeningAnswerFeedback
                      correct={correct}
                      correctText={correctText}
                      submitted={submitted}
                      preloadedExplanation={getPreloadedExplanation?.(qNum) ?? null}
                      detailedExplanation={getDetailedExplanation?.(qNum) ?? null}
                      questionNumber={qNum}
                      showExplanation={showExplanation}
                      onJumpToEvidence={onJumpToEvidence}
                      reviewedStoragePrefix={reviewedStoragePrefix}
                    />
                  ) : null}
                </li>);
                })}
          </ul>
        </section>
        </QuestionBlockHeading>),
        });
    }
    if (singleChoice && singleChoice.questions.length > 0) {
        const qNums = singleChoice.questions.map((q) => q.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "single",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={singleChoice.instruction} segmentIdPrefix={seg("single-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
        <SingleChoiceSection instruction={singleChoice.instruction} questions={singleChoice.questions} segmentIdPrefix={seg("single")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} radioNamePrefix="p2" getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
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
        <ChooseTwoSection key={i} block={block} segmentIdPrefix={seg(`ct2`)} isCorrect={isCorrect} submitted={submitted} getChooseTwoSelection={props.getChooseTwoSelection} toggleChooseTwo={props.toggleChooseTwo} getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
    });
    if (matching) {
        const qNums = matching.years.map((y) => y.qNum);
        const minQ = Math.min(...qNums);
        const maxQ = Math.max(...qNums);
        sections.push({
            minQ,
            maxQ,
            key: "match",
            el: (<QuestionBlockHeading startQ={minQ} endQ={maxQ} instruction={matching.instruction} segmentIdPrefix={seg("match-inst")} instructionsClassName={ieltsPlainInstructionsClass}>
        <MatchingSection instruction={matching.instruction} title={matching.title} options={matching.events} items={matching.years.map((y) => ({ qNum: y.qNum, label: y.year }))} segmentIdPrefix={seg("match")} answers={answers} updateAnswer={updateAnswer} isCorrect={isCorrect} submitted={submitted} getCorrectAnswerText={getCorrectAnswerText} instructionOutside {...reviewProps}/>
        </QuestionBlockHeading>),
        });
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
export const Part2Content = memo(Part2ContentInner);
