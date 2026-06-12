"use client";
import type { SingleChoiceQuestion } from "@/lib/listening-part-content";
import { HighlightableSegment } from "../HighlightContext";
import { IeltsInstructionHighlight } from "@/components/ielts/IeltsInstructionHighlight";
import { tickClass, listeningQuestionTextClass, listeningOptionClass, ieltsQuestionStemClass, } from "./questionStyles";
import { QBadge } from "./QBadge";
import { LetterOptionRow } from "./LetterOptionRow";
import { ListeningAnswerFeedback } from "@/components/listening/listening-answer-feedback";
import type { ListeningReviewExplanationProps } from "@/lib/listening-review-explanation";
type Props = {
    instruction: string;
    questions: SingleChoiceQuestion[];
    segmentIdPrefix: string;
    answers: Record<number, string>;
    updateAnswer: (qNum: number, value: string) => void;
    isCorrect: (qNum: number) => boolean | null;
    submitted: boolean;
    radioNamePrefix?: string;
    getCorrectAnswerText?: (qNum: number) => string | null;
    instructionOutside?: boolean;
    title?: string;
    titleSegmentId?: string;
} & ListeningReviewExplanationProps;
export function SingleChoiceSection({ instruction, questions, segmentIdPrefix, answers, updateAnswer, isCorrect, submitted, radioNamePrefix = "sc", getCorrectAnswerText, instructionOutside, title, titleSegmentId, showExplanation, getPreloadedExplanation, getDetailedExplanation, onJumpToEvidence, reviewedStoragePrefix, }: Props) {
    const seg = (path: string) => `${segmentIdPrefix}-${path}`;
    return (<>
      {!instructionOutside && (<p className={`mb-2 text-base font-semibold text-zinc-800 dark:text-zinc-200`}>
          <HighlightableSegment id={seg("single-inst")}>
            <IeltsInstructionHighlight text={instruction} />
          </HighlightableSegment>
        </p>)}
      <section className="mt-2 w-full">
        {title && (<p className="mb-3 text-center text-base font-bold text-zinc-900 dark:text-zinc-100">
            <HighlightableSegment id={titleSegmentId ?? seg("title")}>{title}</HighlightableSegment>
          </p>)}
      <ul className="space-y-5">
        {[...questions].sort((a, b) => a.qNum - b.qNum).map(({ qNum, text, options }) => {
            const correct = isCorrect(qNum);
            const selected = answers[qNum] ?? "";
            const correctText =
                submitted && correct === false && getCorrectAnswerText
                    ? getCorrectAnswerText(qNum)
                    : null;
            const preloadedExplanation = getPreloadedExplanation?.(qNum) ?? null;
            const detailedExplanation = getDetailedExplanation?.(qNum) ?? null;
            const useExplanationCard =
                Boolean(showExplanation) &&
                submitted &&
                correct === false &&
                Boolean(preloadedExplanation?.evidenceText?.trim());
            return (<li key={qNum} className="space-y-1.5" data-question-number={qNum}>
              <div className={ieltsQuestionStemClass}>
                <QBadge qNum={qNum} correct={correct} variant="outline"/>
                <div className="min-w-0 space-y-0.5">
                  <span className={`block ${listeningQuestionTextClass}`}>
                    <HighlightableSegment id={seg(`q${qNum}-text`)}>
                      {text}
                    </HighlightableSegment>
                  </span>
                  {submitted && !useExplanationCard && (correct !== null || (correct === false && getCorrectAnswerText)) ? (
                    <span className="flex flex-wrap items-center gap-x-2 text-xs font-medium">
                      {correct !== null ? (
                        <span className={tickClass(correct)}>
                          {correct ? "✓" : "✗"}
                        </span>
                      ) : null}
                      {correct === false && getCorrectAnswerText ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          Correct: {getCorrectAnswerText(qNum)}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  {useExplanationCard ? (
                    <ListeningAnswerFeedback
                      correct={correct}
                      correctText={correctText}
                      submitted={submitted}
                      preloadedExplanation={preloadedExplanation}
                      detailedExplanation={detailedExplanation}
                      questionNumber={qNum}
                      showExplanation
                      onJumpToEvidence={onJumpToEvidence}
                      reviewedStoragePrefix={reviewedStoragePrefix}
                    />
                  ) : null}
                </div>
              </div>
              <ul className="ml-7 space-y-0.5">
                {options.map(({ letter, text: optText }) => {
                    const isWrongChoice = submitted && correct === false && selected === letter;
                    const isCorrectChoice = submitted && correct === true && selected === letter;
                    const inputId = `${segmentIdPrefix}-${qNum}-${letter}`;
                    return (<li key={letter}>
                      <LetterOptionRow
                        htmlFor={inputId}
                        letter={letter}
                        selected={selected === letter}
                        disabled={!!submitted}
                        isWrong={!!isWrongChoice}
                        isCorrect={!!isCorrectChoice}
                        inputType="radio"
                        inputName={`${radioNamePrefix}-q-${qNum}`}
                        inputValue={letter}
                        checked={selected === letter}
                        onChange={() => updateAnswer(qNum, letter)}
                      >
                        <span className={`${listeningOptionClass} ${isWrongChoice ? "text-rose-600 dark:text-rose-400" : isCorrectChoice ? "text-emerald-600 dark:text-emerald-400" : ""}`}>
                          <HighlightableSegment id={seg(`q${qNum}-opt-${letter}`)}>
                            {optText}
                          </HighlightableSegment>
                        </span>
                      </LetterOptionRow>
                    </li>);
                })}
              </ul>
            </li>);
        })}
      </ul>
      </section>
    </>);
}
