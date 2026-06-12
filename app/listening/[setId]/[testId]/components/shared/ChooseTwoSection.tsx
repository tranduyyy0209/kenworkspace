"use client";
import type { ChooseTwoBlock } from "@/lib/listening-part-content";
import { HighlightableSegment } from "../HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { tickClass, listeningQuestionTextClass, listeningOptionClass, ieltsQuestionStemClass, } from "./questionStyles";
import { QBadge } from "./QBadge";
import { LetterOptionRow } from "./LetterOptionRow";
type Props = {
    block: ChooseTwoBlock;
    segmentIdPrefix: string;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    getChooseTwoSelection: (primaryQ: number, secondaryQ?: number) => string[];
    toggleChooseTwo: (primaryQ: number, secondaryQ: number, letter: string) => void;
    getCorrectAnswerText?: (qNum: number) => string | null;
    instructionOutside?: boolean;
};
export function ChooseTwoSection({ block, segmentIdPrefix, isCorrect, submitted, getChooseTwoSelection, toggleChooseTwo, getCorrectAnswerText, instructionOutside, }: Props) {
    const [primary, secondary] = block.qNums;
    const key = `${segmentIdPrefix}-${primary}-${secondary}`;
    const correct = !submitted
        ? null
        : block.qNums.length > 0 && block.qNums.every((n) => isCorrect(n) === true);
    const correctLetters: string[] = submitted
        ? (getCorrectAnswerText?.(primary) ?? "")
            .split(/\s*(?:\/|,| or )\s*/i)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        : [];
    return (<>
      {!instructionOutside ? (
      <p className="mb-2 text-base font-semibold text-zinc-800 dark:text-zinc-200">
        <HighlightableSegment id={`${key}-inst`}>
          <IeltsInstructionHighlight text={block.instruction} />
        </HighlightableSegment>
      </p>
      ) : null}
      <div className={`mb-2 ${ieltsQuestionStemClass}`} data-question-number={primary}>
        <QBadge qNum={primary} correct={correct} variant="outline" label={block.qNums.length === 2 ? `${block.qNums[0]}–${block.qNums[1]}` : undefined}/>
        <div className="min-w-0 space-y-0.5">
          <span className={`block ${listeningQuestionTextClass}`}>
            <HighlightableSegment id={`${key}-q`}>{block.question}</HighlightableSegment>
          </span>
          {submitted ? (
            <span className="flex flex-wrap items-center gap-x-2 text-xs font-medium">
              {correctLetters.length > 0 && !correct
                ? correctLetters.map((letter) => {
                      const selected = getChooseTwoSelection(primary, secondary).includes(letter);
                      return (
                          <span
                              key={letter}
                              className={
                                  selected
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-red-600 dark:text-red-400"
                              }
                          >
                              {selected ? "✓" : "✗"} {letter}
                          </span>
                      );
                  })
                : block.qNums.map((n) => {
                      const c = isCorrect(n);
                      return c !== null ? (
                          <span key={n} className={tickClass(c)}>
                              {c ? "✓" : "✗"}
                          </span>
                      ) : null;
                  })}
            </span>
          ) : null}
        </div>
      </div>
      <ul className="ml-7 mt-2 space-y-0.5">
        {block.options.map(({ letter, text }) => {
            const selected = getChooseTwoSelection(primary, secondary).includes(letter);
            const isCorrectOption = correctLetters.includes(letter);
            const isWrongChoice = submitted && correct === false && selected && !isCorrectOption;
            const isCorrectChoice = submitted && selected && isCorrectOption;
            const inputId = `${key}-${letter}`;
            return (<li key={letter}>
              <LetterOptionRow
                htmlFor={inputId}
                letter={letter}
                selected={selected}
                disabled={!!submitted}
                isWrong={!!isWrongChoice}
                isCorrect={!!isCorrectChoice}
                inputType="checkbox"
                inputValue={letter}
                checked={selected}
                onChange={() => toggleChooseTwo(primary, secondary, letter)}
              >
                <span className={`${listeningOptionClass} ${isWrongChoice ? "text-red-600 dark:text-red-400" : isCorrectChoice ? "text-emerald-600 dark:text-emerald-400" : ""}`}>
                  <HighlightableSegment id={`${key}-opt-${letter}`}>{text}</HighlightableSegment>
                </span>
              </LetterOptionRow>
            </li>);
        })}
      </ul>
    </>);
}
