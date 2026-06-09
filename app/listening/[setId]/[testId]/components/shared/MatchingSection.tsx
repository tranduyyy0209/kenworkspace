"use client";
import { HighlightableSegment } from "../HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { QBadge } from "./QBadge";
import { listeningSectionCardClass, selectClass, tickClass } from "./questionStyles";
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
    /** Không dùng list-disc (chỉ bật cho từng bài cần). */
    optionsPlainList?: boolean;
    instructionOutside?: boolean;
};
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
}) {
    const correct = isCorrect(qNum);
    return (
        <li
            key={qNum}
            className="flex flex-wrap items-center gap-x-2 gap-y-1"
            data-question-number={qNum}
        >
            {itemsBullet ? (
                <span
                    className="shrink-0 select-none font-medium text-zinc-800 dark:text-zinc-200"
                    aria-hidden
                >
                    •
                </span>
            ) : null}
            <QBadge qNum={qNum} correct={correct} variant="border" />
            <span className="text-zinc-700 dark:text-zinc-300">
                <HighlightableSegment id={`${segmentIdPrefix}-item-${qNum}`}>
                    {String(label)}
                </HighlightableSegment>
            </span>
            <select
                value={answers[qNum] ?? ""}
                onChange={(e) => updateAnswer(qNum, e.target.value)}
                disabled={submitted}
                className={selectClass(correct)}
            >
                <option value="">—</option>
                {options.map(({ letter: L }) => (
                    <option key={L} value={L}>
                        {L}
                    </option>
                ))}
            </select>
            {submitted && correct !== null && (
                <span className={`text-xs font-medium ${tickClass(correct)}`}>
                    {correct ? "✓" : "✗"}
                </span>
            )}
            {submitted && correct === false && getCorrectAnswerText && (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    Correct: {getCorrectAnswerText(qNum)}
                </span>
            )}
        </li>
    );
}
export function MatchingSection({ instruction, title, optionsHeading, itemsHeading, itemsBullet, sideBySide, options, items, segmentIdPrefix, answers, updateAnswer, isCorrect, submitted, getCorrectAnswerText, optionsPlainList = false, instructionOutside, }: Props) {
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    const sortedItems = [...items].sort((a, b) => a.qNum - b.qNum);
    const optionsList = (
        <ul
            className={
                optionsPlainList || sideBySide
                    ? "list-none space-y-1 pl-0 text-zinc-700 dark:text-zinc-300"
                    : "list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300 [&_li]:marker:text-[0.65em]"
            }
        >
            {options.map(({ letter, text }) => (
                <li key={letter}>
                    <span className="font-semibold">{letter}</span>{" "}
                    <HighlightableSegment id={seg(`opt-${letter}`)}>
                        {text}
                    </HighlightableSegment>
                </li>
            ))}
        </ul>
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
                }),
            )}
        </ul>
    );
    return (<>
      {!instructionOutside ? (
      <p className="mb-2 text-base font-semibold text-zinc-800 dark:text-zinc-200">
        <HighlightableSegment id={seg("inst")}>
          <IeltsInstructionHighlight text={instruction} />
        </HighlightableSegment>
      </p>
      ) : null}
      {title && (<p className="mb-2 font-semibold text-zinc-700 dark:text-zinc-300">
          <HighlightableSegment id={seg("title")}>{title}</HighlightableSegment>
        </p>)}
      <section className={`mt-4 ${listeningSectionCardClass} ${sideBySide ? "p-4 sm:p-5" : ""}`}>
      {sideBySide && itemsHeading && optionsHeading ? (
        <div className="grid gap-6 md:grid-cols-2 md:gap-8">
          <div>
            <p className="mb-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              <HighlightableSegment id={seg("items-heading")}>
                {itemsHeading}
              </HighlightableSegment>
            </p>
            {itemsList}
          </div>
          <div>
            <p className="mb-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              <HighlightableSegment id={seg("options-heading")}>
                {optionsHeading}
              </HighlightableSegment>
            </p>
            {optionsList}
          </div>
        </div>
      ) : (
        <>
          <div className="mb-4">{optionsList}</div>
          {itemsList}
        </>
      )}
      </section>
    </>);
}
