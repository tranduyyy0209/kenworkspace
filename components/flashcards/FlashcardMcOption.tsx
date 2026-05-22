"use client";

import { QuizOptionFeedback } from "@/components/flashcards/QuizOptionFeedback";
import { QuizOptionLabel } from "@/components/flashcards/QuizOptionLabel";
import type { QuizFeedbackReason } from "@/lib/flashcard-quiz-ai";

type Props = {
  label: string;
  explanation?: string;
  explanationDetail?: string;
  microTip?: string;
  reasonType?: QuizFeedbackReason;
  revealed: boolean;
  isCorrect: boolean;
  isPick: boolean;
  boxClass: string;
  optionClassName?: string;
  labelClassName?: string;
  /** Override full button classes (e.g. passage compact row). */
  buttonClassName?: string;
  disabled: boolean;
  onSelect: () => void;
  /** e.g. passage blank "A." prefix */
  idPrefix?: string;
};

/** MC row: option text only in the button; feedback sits outside (no in-sentence highlight). */
export function FlashcardMcOption({
  label,
  explanation,
  explanationDetail,
  microTip,
  reasonType,
  revealed,
  isCorrect,
  isPick,
  boxClass,
  optionClassName = "",
  labelClassName,
  buttonClassName,
  disabled,
  onSelect,
  idPrefix,
}: Props) {
  /** Correct option: green border only — no definition dump under the sentence. */
  const showFeedback =
    revealed && Boolean(explanation?.trim()) && isPick && !isCorrect;

  const defaultButtonClass = `w-full rounded-xl border px-4 py-3 text-left transition ${optionClassName} ${boxClass} ${
    revealed
      ? "cursor-default"
      : "hover:border-zinc-300 hover:bg-zinc-50 hover:shadow-sm active:scale-[0.995] dark:hover:border-zinc-500 dark:hover:bg-zinc-800/80"
  }`;

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={onSelect}
        className={buttonClassName ?? defaultButtonClass}
      >
        {idPrefix ? (
          <span className="font-medium text-zinc-600 dark:text-zinc-400">
            {idPrefix}{" "}
          </span>
        ) : null}
        <span className={labelClassName}>
          <QuizOptionLabel label={label} />
        </span>
      </button>
      {showFeedback ? (
        <div className="px-1 pt-0.5">
          <QuizOptionFeedback
            summary={explanation ?? ""}
            detail={explanationDetail}
            microTip={isCorrect ? microTip : undefined}
            reasonType={reasonType}
            tone={isCorrect ? "correct" : "wrong-pick"}
          />
        </div>
      ) : null}
    </>
  );
}
