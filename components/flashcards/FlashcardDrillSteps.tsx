"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import type {
  AiGapQuestion,
  AiOrderQuestion,
  AiPassageClozeQuestion,
} from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { splitPassageWithBlanks } from "@/lib/flashcard-passage-render";
import { QuizOptionFeedback } from "@/components/flashcards/QuizOptionFeedback";
import { QuizOptionLabel } from "@/components/flashcards/QuizOptionLabel";

/** Drop literal underscore blanks from stored examples — UI draws one line via border-b. */
function cleanPassageText(text: string): string {
  return text.replace(/_{2,}/g, " ").replace(/\s{2,}/g, " ");
}
import {
  gapExpectedAnswer,
  gapTypedAnswerCorrect,
} from "@/lib/flashcard-quiz";
import {
  firstTypingHint,
  gapUsesTypingInput,
  secondTypingHint,
} from "@/lib/flashcard-gap-typing";
import { gapHasMcOptions } from "@/lib/flashcard-gap-mc";
import { orderAnswerMatches } from "@/lib/flashcard-quiz-order";
import { fillTemplate } from "@/lib/fill-template";
import {
  FLASHCARD_DRILL_BODY_CLASS,
  FLASHCARD_DRILL_PROMPT_CLASS,
} from "@/lib/flashcard-display";
import type { TranslationKey } from "@/lib/i18n";

type GapTypedProps = {
  gapQ: AiGapQuestion;
  card: Flashcard;
  gapAnswer: string;
  setGapAnswer: (v: string) => void;
  gapResult: "idle" | "right" | "wrong";
  onGrade: () => void;
  onNext: () => void;
  onSkip?: () => void;
  t: (key: TranslationKey) => string;
};

export function GapTypedStep({
  gapQ,
  card,
  gapAnswer,
  setGapAnswer,
  gapResult,
  onGrade,
  onNext,
  onSkip,
  t,
}: GapTypedProps) {
  const revealed = gapResult !== "idle";
  const expected = gapExpectedAnswer(gapQ, card);
  const [hintLevel, setHintLevel] = useState(0);

  useEffect(() => {
    if (revealed || gapAnswer.trim()) {
      setHintLevel(0);
      return;
    }
    const t1 = window.setTimeout(() => setHintLevel(1), 3000);
    const t2 = window.setTimeout(() => setHintLevel(2), 6500);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [revealed, gapAnswer, gapQ.before, gapQ.after]);

  const letterHint = firstTypingHint(expected);
  const meaningHint = secondTypingHint(card);

  return (
    <div className="space-y-3">
      <p className={FLASHCARD_DRILL_PROMPT_CLASS}>
        {gapQ.prompt || t("flashcardGapPrompt")}
      </p>
      <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-100">
        {gapQ.before}
        {revealed ? (
          <span
            className={`mx-1 inline-block border-b-2 px-1 font-semibold ${
              gapResult === "right"
                ? "border-emerald-500/90 text-emerald-800 dark:text-emerald-300"
                : "border-red-400 text-red-800 dark:text-red-300"
            }`}
          >
            {expected}
          </span>
        ) : (
          <input
            type="text"
            value={gapAnswer}
            onChange={(e) => setGapAnswer(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && gapAnswer.trim()) {
                e.preventDefault();
                onGrade();
              }
            }}
            autoComplete="off"
            spellCheck={false}
            disabled={revealed}
            className="mx-1 inline-block min-w-[6rem] max-w-[14rem] border-b-2 border-amber-500/80 bg-transparent px-1 text-center font-semibold text-amber-900 outline-none dark:text-amber-200"
            aria-label={t("flashcardGapPrompt")}
          />
        )}
        {gapQ.after}
      </p>
      {!revealed && hintLevel >= 1 && letterHint ? (
        <p className="rounded-lg border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs text-amber-950 dark:border-amber-900/40 dark:bg-amber-950/25 dark:text-amber-100">
          <span className="font-semibold">{t("flashcardContextClue")}</span>{" "}
          {fillTemplate(t("flashcardGapHintStarts"), { letter: letterHint })}
          {hintLevel >= 2 && meaningHint ? (
            <>
              {" "}
              · {fillTemplate(t("flashcardGapHintMeaning"), { hint: meaningHint })}
            </>
          ) : null}
        </p>
      ) : null}
      {revealed && gapResult === "wrong" ? (
        <p className="text-sm text-red-700 dark:text-red-300">
          {fillTemplate(t("flashcardGapHint"), { answer: expected })}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {revealed ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("flashcardDrillNext")}
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}
        {onSkip ? (
          <button
            type="button"
            onClick={onSkip}
            disabled={revealed}
            className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-40"
          >
            {t("flashcardSkipGap")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

type GapMcProps = {
  gapQ: AiGapQuestion;
  pick: string | null;
  result: "idle" | "right" | "wrong";
  onSelect: (id: string) => void;
  onNext: () => void;
  t: (key: TranslationKey) => string;
};

export function GapMcStep({
  gapQ,
  pick,
  result,
  onSelect,
  onNext,
  t,
}: GapMcProps) {
  const revealed = result !== "idle";

  return (
    <div className="space-y-3">
      <p className={FLASHCARD_DRILL_PROMPT_CLASS}>
        {gapQ.prompt || t("flashcardGapMcPrompt")}
      </p>
      <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-100">
        {gapQ.before}
        <span className="mx-1 inline-block min-w-[4rem] border-b-2 border-amber-500/80 px-1 font-semibold text-amber-900 dark:text-amber-200">
          {revealed
            ? (gapQ.options.find((o) => o.id === pick)?.label ?? "…")
            : "\u00a0"}
        </span>
        {gapQ.after}
      </p>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {gapQ.options.map((opt) => {
          const isCorrect = opt.id === gapQ.correctId;
          const isPick = pick === opt.id;
          let boxClass =
            "border-zinc-200 bg-white dark:border-zinc-600 dark:bg-zinc-900/40";
          if (revealed) {
            if (isCorrect) {
              boxClass =
                "border-emerald-500 bg-emerald-50/90 dark:border-emerald-600 dark:bg-emerald-950/35";
            } else if (isPick) {
              boxClass =
                "border-red-400 bg-red-50/90 dark:border-red-500 dark:bg-red-950/30";
            }
          } else if (isPick) {
            boxClass =
              "border-zinc-400 bg-zinc-50 dark:border-zinc-500 dark:bg-zinc-800";
          }
          return (
            <li key={opt.id}>
              <button
                type="button"
                disabled={revealed}
                onClick={() => onSelect(opt.id)}
                className={`w-full rounded-lg border px-3 py-2.5 text-left text-sm transition ${boxClass} ${
                  revealed ? "cursor-default" : "hover:border-zinc-400"
                }`}
              >
                <QuizOptionLabel
                  label={opt.label}
                  highlight={
                    revealed && !isCorrect ? opt.wrongHighlight : undefined
                  }
                />
                {revealed && opt.explanation ? (
                  <QuizOptionFeedback
                    summary={opt.explanation ?? ""}
                    detail={opt.explanationDetail}
                    microTip={isCorrect ? opt.microTip : undefined}
                    reasonType={opt.reasonType}
                    tone={
                      isCorrect
                        ? "correct"
                        : isPick
                          ? "wrong-pick"
                          : "muted"
                    }
                  />
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
      {revealed ? (
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          {t("flashcardDrillNext")}
          <ChevronRight className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

type OrderProps = {
  orderQ: AiOrderQuestion;
  picked: string[];
  setPicked: (tokens: string[]) => void;
  result: "idle" | "right" | "wrong";
  onComplete: (right: boolean) => void;
  onNext: () => void;
  onSkip?: () => void;
  t: (key: TranslationKey) => string;
};

export function OrderPhraseStep({
  orderQ,
  picked,
  setPicked,
  result,
  onComplete,
  onNext,
  onSkip,
  t,
}: OrderProps) {
  const revealed = result !== "idle";
  const [pickedSlots, setPickedSlots] = useState<number[]>([]);

  useEffect(() => {
    setPickedSlots([]);
    setPicked([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset bank when sentence changes
  }, [orderQ.phrase, orderQ.bank.length]);

  function addToken(tok: string, bankIndex: number) {
    if (revealed || pickedSlots.includes(bankIndex)) return;
    const nextSlots = [...pickedSlots, bankIndex];
    setPickedSlots(nextSlots);
    setPicked(nextSlots.map((i) => orderQ.bank[i]!));
  }

  function submitOrder() {
    if (revealed || picked.length !== orderQ.correctTokens.length) return;
    onComplete(orderAnswerMatches(picked, orderQ.correctTokens));
  }

  const readyToCheck =
    !revealed && picked.length === orderQ.correctTokens.length;

  function removeLast() {
    if (revealed || pickedSlots.length === 0) return;
    const nextSlots = pickedSlots.slice(0, -1);
    setPickedSlots(nextSlots);
    setPicked(nextSlots.map((i) => orderQ.bank[i]!));
  }

  return (
    <div className="space-y-4">
      <p className={FLASHCARD_DRILL_PROMPT_CLASS}>{orderQ.prompt}</p>
      <div
        className={`min-h-[3rem] rounded-xl border px-4 py-3 ${FLASHCARD_DRILL_BODY_CLASS} ${
          revealed
            ? result === "right"
              ? "border-emerald-500 bg-emerald-50/80 dark:border-emerald-600 dark:bg-emerald-950/30"
              : "border-red-400 bg-red-50/80 dark:border-red-500 dark:bg-red-950/25"
            : "border-dashed border-zinc-300 bg-zinc-50/80 dark:border-zinc-600 dark:bg-zinc-900/40"
        }`}
      >
        {picked.length > 0 ? picked.join(" ") : null}
      </div>
      {!revealed ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={removeLast}
            disabled={picked.length === 0}
            className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 disabled:opacity-40 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            {t("flashcardOrderUndo")}
          </button>
          {readyToCheck ? (
            <button
              type="button"
              onClick={submitOrder}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {t("flashcardCheckAnswer")}
            </button>
          ) : null}
          {onSkip ? (
            <button
              type="button"
              onClick={onSkip}
              className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              {t("flashcardSkipOrder")}
            </button>
          ) : null}
        </div>
      ) : null}
      {revealed && result === "wrong" ? (
        <p className="text-sm text-red-700 dark:text-red-300">
          {fillTemplate(t("flashcardOrderCorrect"), { phrase: orderQ.phrase })}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {orderQ.bank.map((tok, i) =>
          pickedSlots.includes(i) ? null : (
            <button
              key={`${i}-${tok}`}
              type="button"
              disabled={revealed}
              onClick={() => addToken(tok, i)}
              className="rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-800 shadow-sm hover:border-zinc-400 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {tok}
            </button>
          ),
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {revealed ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("flashcardDrillNext")}
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

type PassageProps = {
  passageQ: AiPassageClozeQuestion;
  picks: Record<string, string>;
  results: Record<string, "right" | "wrong">;
  onPick: (blankId: string, optionId: string, right: boolean) => void;
  onNext: () => void;
  onSkip: () => void;
  t: (key: TranslationKey) => string;
};

export function PassageClozeStep({
  passageQ,
  picks,
  results,
  onPick,
  onNext,
  onSkip,
  t,
}: PassageProps) {
  const segments = splitPassageWithBlanks(passageQ.passage);
  const allAnswered = passageQ.blanks.every((b) => picks[b.id]);
  const allCorrect =
    allAnswered &&
    passageQ.blanks.every((b) => results[b.id] === "right");
  const hasWrong =
    allAnswered &&
    passageQ.blanks.some((b) => results[b.id] === "wrong");

  return (
    <div className="space-y-4">
      <p className={FLASHCARD_DRILL_PROMPT_CLASS}>
        {passageQ.instruction}
      </p>
      {passageQ.title ? (
        <p className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
          {passageQ.title}
        </p>
      ) : null}
      <p className="rounded-lg border border-zinc-100 bg-zinc-50/90 px-4 py-3 text-base leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-100">
        {segments.map((seg, i) => {
          if (seg.kind === "text") {
            return <span key={`t-${i}`}>{cleanPassageText(seg.text)}</span>;
          }
          const blankId = seg.blankId;
          const blank = passageQ.blanks.find((b) => b.id === blankId);
          if (!blank) return <span key={`b-${i}`}>{`{{${blankId}}}`}</span>;
          const pick = picks[blankId];
          const blankResult = results[blankId];
          const showResult = blankResult != null;

          return (
            <span key={`b-${i}`} className="mx-0.5 inline">
              <span
                className={`inline-flex min-w-[4.5rem] items-center justify-center border-b-2 px-1 font-semibold ${
                  showResult
                    ? blankResult === "right"
                      ? "border-emerald-500 text-emerald-800 dark:text-emerald-300"
                      : "border-red-400 text-red-800 dark:text-red-300"
                    : "border-amber-500/80 text-amber-900 dark:text-amber-200"
                }`}
              >
                {pick
                  ? (blank.options.find((o) => o.id === pick)?.label ?? "…")
                  : "\u00a0"}
              </span>
            </span>
          );
        })}
      </p>
      <div className="space-y-5 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        {passageQ.blanks.map((blank, blankIdx) => {
          const pick = picks[blank.id];
          const blankRevealed = results[blank.id] != null;
          return (
            <div
              key={blank.id}
              className={
                blankIdx > 0
                  ? "space-y-2 border-t border-zinc-100 pt-4 dark:border-zinc-800"
                  : "space-y-2"
              }
            >
              <ul className="space-y-1.5">
                {blank.options.map((opt) => {
                  const isPick = pick === opt.id;
                  const isCorrect = opt.id === blank.correctId;
                  let rowClass =
                    "border-zinc-200 bg-white dark:border-zinc-600 dark:bg-zinc-900/40";
                  if (blankRevealed) {
                    if (isCorrect) {
                      rowClass =
                        "border-emerald-500 bg-emerald-50/90 dark:border-emerald-600 dark:bg-emerald-950/35";
                    } else if (isPick) {
                      rowClass =
                        "border-red-400 bg-red-50/90 dark:border-red-500 dark:bg-red-950/30";
                    }
                  } else if (isPick) {
                    rowClass =
                      "border-zinc-400 bg-zinc-50 dark:border-zinc-500 dark:bg-zinc-800";
                  }
                  return (
                    <li key={opt.id}>
                      <button
                        type="button"
                        disabled={blankRevealed}
                        onClick={() =>
                          onPick(blank.id, opt.id, opt.id === blank.correctId)
                        }
                        className={`w-full rounded-lg border px-3 py-2 text-left text-sm transition ${rowClass} ${
                          blankRevealed ? "cursor-default" : "hover:border-zinc-400"
                        }`}
                      >
                        <span className="font-medium text-zinc-600 dark:text-zinc-400">
                          {opt.id.toUpperCase()}.
                        </span>{" "}
                        <QuizOptionLabel
                          label={opt.label}
                          highlight={
                            blankRevealed && !isCorrect
                              ? opt.wrongHighlight
                              : undefined
                          }
                        />
                        {blankRevealed && opt.explanation ? (
                          <QuizOptionFeedback
                            summary={opt.explanation ?? ""}
                            detail={opt.explanationDetail}
                            microTip={isCorrect ? opt.microTip : undefined}
                            reasonType={opt.reasonType}
                            tone={
                              isCorrect
                                ? "correct"
                                : isPick
                                  ? "wrong-pick"
                                  : "muted"
                            }
                          />
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {hasWrong ? (
          <p className="w-full text-sm text-amber-800 dark:text-amber-200">
            {t("flashcardPassageRetryHint")}
          </p>
        ) : null}
        {allCorrect ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {t("flashcardDrillNext")}
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : null}
        <button
          type="button"
          onClick={onSkip}
          disabled={allAnswered && !allCorrect}
          className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-40"
        >
          {t("flashcardSkipPassage")}
        </button>
      </div>
    </div>
  );
}

export function gradeGapTyped(
  gapQ: AiGapQuestion,
  card: Flashcard,
  gapAnswer: string,
): boolean {
  return gapTypedAnswerCorrect(gapAnswer, gapQ, card);
}
