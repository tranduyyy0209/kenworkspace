"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Loader2, RotateCcw, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { QuizOptionFeedback } from "@/components/flashcards/QuizOptionFeedback";
import type { AiQuizOption } from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { fetchCardQuiz } from "@/lib/flashcard-fetch-quiz";
import {
  type AiCardQuiz,
  type DrillStepKind,
} from "@/lib/flashcard-quiz-ai";
import { fillTemplate } from "@/lib/fill-template";
import {
  GapMcStep,
  GapTypedStep,
  OrderPhraseStep,
  PassageClozeStep,
  gradeGapTyped,
} from "@/components/flashcards/FlashcardDrillSteps";
import { gapUsesTypingInput } from "@/lib/flashcard-gap-typing";
import {
  correctOptionLabel,
  prepareQuizForPracticeRound,
  quizStepKinds,
  resolveActiveDrillStep,
} from "@/lib/flashcard-quiz-present";
import {
  PRACTICE_DAILY_MIN_ANSWERED,
  qualifiesForDailyPracticeTask,
} from "@/lib/flashcard-practice-session";

type Props = {
  cards: Flashcard[];
  /** Full library for distractors / pool hints (hub passes all saved cards). */
  distractorPool?: Flashcard[];
  /** Hide per-set practice launcher; use global Practice hub instead. */
  hideLauncher?: boolean;
  /** Start drill immediately (hub mode). */
  autoStart?: boolean;
  /** Hub / daily task: one random step per word (~10 questions per round). */
  oneQuestionPerWord?: boolean;
  onSessionEnd?: () => void;
};

type DrillStep = DrillStepKind;

function firstStepForQuiz(quiz: AiCardQuiz): DrillStep {
  return quizStepKinds(quiz)[0] ?? "gap";
}

function nextStepAfterQuiz(
  quiz: AiCardQuiz,
  currentStep: DrillStep,
): DrillStep | "next-word" {
  const steps = quizStepKinds(quiz);
  const i = steps.indexOf(currentStep);
  if (i === -1 || i >= steps.length - 1) return "next-word";
  return steps[i + 1]!;
}

function shuffleCards(cards: Flashcard[]): Flashcard[] {
  const a = [...cards];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Same card can appear twice in one round — separate quiz per slot. */
function quizSlotKey(cardId: string, index: number): string {
  return `${cardId}@${index}`;
}

export function FlashcardDailyReview({
  cards,
  distractorPool,
  hideLauncher = false,
  autoStart = false,
  oneQuestionPerWord = false,
  onSessionEnd,
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);
  const [step, setStep] = useState<DrillStep>("gap");
  const [contextPick, setContextPick] = useState<string | null>(null);
  const [contextResult, setContextResult] = useState<
    "idle" | "right" | "wrong"
  >("idle");
  const [sentencePick, setSentencePick] = useState<string | null>(null);
  const [sentenceResult, setSentenceResult] = useState<
    "idle" | "right" | "wrong"
  >("idle");
  const [gapAnswer, setGapAnswer] = useState("");
  const [gapPick, setGapPick] = useState<string | null>(null);
  const [gapResult, setGapResult] = useState<"idle" | "right" | "wrong">("idle");
  const [orderTokens, setOrderTokens] = useState<string[]>([]);
  const [orderResult, setOrderResult] = useState<"idle" | "right" | "wrong">(
    "idle",
  );
  const [passagePicks, setPassagePicks] = useState<Record<string, string>>({});
  const [passageResults, setPassageResults] = useState<
    Record<string, "right" | "wrong">
  >({});
  const [correctCount, setCorrectCount] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [dailyTaskQualified, setDailyTaskQualified] = useState(true);
  const [drillOrder, setDrillOrder] = useState<Flashcard[]>([]);
  const [quizByCardId, setQuizByCardId] = useState<Record<string, AiCardQuiz>>(
    {},
  );
  const [loadingCardId, setLoadingCardId] = useState<string | null>(null);
  const quizLoadInFlightRef = useRef(new Set<string>());
  const sessionGenRef = useRef(0);
  const autoStartedRef = useRef(false);
  const practiceDailyCountedRef = useRef(false);
  const usedCorrectLabelsRef = useRef(new Set<string>());
  const correctCountRef = useRef(0);
  const answeredCountRef = useRef(0);
  const servedCountRef = useRef(0);
  const currentCardIdRef = useRef<string | null>(null);

  function storeQuizForSlot(
    slotKey: string,
    quiz: AiCardQuiz,
    gen: number,
    cardForGap: Flashcard,
  ): AiCardQuiz | null {
    if (gen !== sessionGenRef.current) return null;
    const prepared = oneQuestionPerWord
      ? prepareQuizForPracticeRound(
          quiz,
          { avoidCorrectLabels: usedCorrectLabelsRef.current },
          cardForGap,
          pool,
        )
      : quiz;
    if (quizStepKinds(prepared).length > 0) {
      servedCountRef.current += 1;
    }
    setQuizByCardId((prev) => ({ ...prev, [slotKey]: prepared }));
    return prepared;
  }

  const pool = distractorPool ?? cards;
  const drillCards = drillOrder.length > 0 ? drillOrder : cards;
  const cardIdsKey = useMemo(
    () => cards.map((c) => c.id).join(","),
    [cards],
  );
  const current = drillCards[wordIndex] ?? null;
  currentCardIdRef.current = current?.id ?? null;
  const currentSlotKey = current
    ? quizSlotKey(current.id, wordIndex)
    : null;
  const currentQuiz = currentSlotKey
    ? quizByCardId[currentSlotKey]
    : undefined;
  const contextQ = currentQuiz?.context ?? null;
  const sentenceQ = currentQuiz?.sentence ?? null;
  const activeStep = resolveActiveDrillStep(step, currentQuiz);
  const gapQ = currentQuiz?.gap ?? null;
  const orderQ = currentQuiz?.order ?? null;
  const passageQ = currentQuiz?.passage ?? null;
  const quizReady =
    Boolean(currentQuiz) && quizStepKinds(currentQuiz!).length > 0;
  const quizLoading = Boolean(
    open && current && !quizReady && loadingCardId === current.id,
  );
  const quizPending = Boolean(open && current && !quizReady && !quizLoading);

  function syncStepToQuiz(prepared: AiCardQuiz) {
    const steps = quizStepKinds(prepared);
    if (steps.length === 0) return;
    setStep((prev) =>
      steps.includes(prev) ? prev : firstStepForQuiz(prepared),
    );
  }

  function recordAnswered() {
    answeredCountRef.current += 1;
  }

  function loadQuizForCard(
    card: Flashcard,
    slotIndex: number,
    opts?: { prefetch?: boolean },
  ) {
    const id = card.id;
    const slotKey = quizSlotKey(id, slotIndex);
    const gen = sessionGenRef.current;
    if (quizLoadInFlightRef.current.has(slotKey)) return;

    const existing = quizByCardId[slotKey];
    if (existing && quizStepKinds(existing).length > 0) {
      if (
        !opts?.prefetch &&
        card.id === currentCardIdRef.current &&
        slotIndex === wordIndex
      ) {
        syncStepToQuiz(existing);
      }
      return;
    }

    quizLoadInFlightRef.current.add(slotKey);
    if (!opts?.prefetch) {
      setLoadingCardId(id);
    }

    void fetchCardQuiz(card, pool, {
      fresh: true,
      sessionKey: `${gen}-${slotIndex}-${id}`,
    })
      .then(({ quiz }) => {
        if (gen !== sessionGenRef.current) return;
        const prepared = storeQuizForSlot(slotKey, quiz, gen, card);
        if (
          prepared &&
          !opts?.prefetch &&
          card.id === currentCardIdRef.current &&
          slotIndex === wordIndex
        ) {
          syncStepToQuiz(prepared);
        }
      })
      .finally(() => {
        quizLoadInFlightRef.current.delete(slotKey);
        setLoadingCardId((lid) => (lid === id ? null : lid));
      });
  }

  useEffect(() => {
    if (!open || !current) return;

    loadQuizForCard(current, wordIndex);

    const ordered = drillOrder.length > 0 ? drillOrder : cards;
    const next = ordered[wordIndex + 1];
    if (next) {
      loadQuizForCard(next, wordIndex + 1, { prefetch: true });
    }
  }, [open, current?.id, wordIndex, cardIdsKey, drillOrder, cards]);

  useEffect(() => {
    if (!open || !current || quizLoading || quizPending) return;
    if (currentQuiz && quizStepKinds(currentQuiz).length === 0) {
      skipEmptyCard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- advance when loaded quiz is empty
  }, [open, current?.id, currentQuiz, quizLoading, quizPending]);

  useEffect(() => {
    if (!open || !currentQuiz || quizLoading) return;
    const steps = quizStepKinds(currentQuiz);
    if (steps.length > 0 && !steps.includes(step)) {
      setStep(firstStepForQuiz(currentQuiz));
      resetStepState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- align step when quiz arrives
  }, [open, currentQuiz, quizLoading, step]);

  useEffect(() => {
    if (!autoStart || autoStartedRef.current || cards.length === 0) return;
    autoStartedRef.current = true;
    startDrill();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when hub mounts
  }, [autoStart, cards.length]);

  function skipEmptyCard() {
    if (wordIndex + 1 < drillCards.length) {
      const nextCard = drillCards[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      const nextQuiz = quizByCardId[quizSlotKey(nextCard.id, wordIndex + 1)];
      setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "gap");
      resetStepState();
      return;
    }
    completePracticeRound();
  }

  function completePracticeRound() {
    const total = drillCards.length;
    const qualified =
      servedCountRef.current > 0 &&
      qualifiesForDailyPracticeTask(
        correctCountRef.current,
        answeredCountRef.current,
        total,
      );
    setDailyTaskQualified(qualified);
    setOpen(false);
    setWordIndex(0);
    setStep("gap");
    setSessionDone(true);
    resetStepState();
    if (qualified && !practiceDailyCountedRef.current) {
      practiceDailyCountedRef.current = true;
      void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
        ({ incrementVocabPracticeCounter }) =>
          incrementVocabPracticeCounter(),
      );
    }
  }

  function resetStepState() {
    setContextPick(null);
    setContextResult("idle");
    setSentencePick(null);
    setSentenceResult("idle");
    setGapAnswer("");
    setGapPick(null);
    setGapResult("idle");
    setOrderTokens([]);
    setOrderResult("idle");
    setPassagePicks({});
    setPassageResults({});
  }

  function rememberCorrectLabel(label: string | null) {
    const trimmed = label?.trim();
    if (trimmed) usedCorrectLabelsRef.current.add(trimmed);
  }

  function markStepCorrect() {
    correctCountRef.current += 1;
    setCorrectCount(correctCountRef.current);
    if (!currentQuiz) return;
    if (activeStep === "context") {
      rememberCorrectLabel(correctOptionLabel(currentQuiz.context));
    } else if (activeStep === "sentence") {
      rememberCorrectLabel(correctOptionLabel(currentQuiz.sentence));
    } else if (activeStep === "gap" && currentQuiz.gap) {
      rememberCorrectLabel(currentQuiz.gap.answer);
    } else if (activeStep === "order" && currentQuiz.order) {
      rememberCorrectLabel(currentQuiz.order.phrase);
    } else if (activeStep === "passage" && currentQuiz.passage) {
      const targetBlank = currentQuiz.passage.blanks[0];
      rememberCorrectLabel(
        targetBlank ? correctOptionLabel(targetBlank) : null,
      );
    }
  }

  function nextStepAfter(currentStep: DrillStep): DrillStep | "next-word" {
    if (!currentQuiz) return "next-word";
    return nextStepAfterQuiz(currentQuiz, currentStep);
  }

  function advance() {
    if (!current) return;

    if (currentQuiz && quizStepKinds(currentQuiz).length === 0) {
      skipEmptyCard();
      return;
    }

    const next = nextStepAfter(activeStep);
    if (next !== "next-word") {
      setStep(next);
      resetStepState();
      return;
    }

    if (wordIndex + 1 < drillCards.length) {
      const nextCard = drillCards[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      const nextQuiz = quizByCardId[quizSlotKey(nextCard.id, wordIndex + 1)];
      setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "gap");
      resetStepState();
      return;
    }

    completePracticeRound();
  }

  function gradeMcPick(
    pick: string,
    correctId: string,
    setPick: (id: string) => void,
    setResult: (r: "right" | "wrong") => void,
  ) {
    setPick(pick);
    const right = pick === correctId;
    setResult(right ? "right" : "wrong");
    recordAnswered();
    if (right) markStepCorrect();
  }

  function selectContext(id: string) {
    if (!contextQ || contextResult !== "idle") return;
    gradeMcPick(id, contextQ.correctId, setContextPick, setContextResult);
  }

  function selectSentence(id: string) {
    if (!sentenceQ || sentenceResult !== "idle") return;
    gradeMcPick(id, sentenceQ.correctId, setSentencePick, setSentenceResult);
  }

  function handleGapTypedGrade() {
    if (!current || !gapQ || gapResult !== "idle") return;
    if (!gapAnswer.trim()) return;
    const right = gradeGapTyped(gapQ, current, gapAnswer);
    setGapResult(right ? "right" : "wrong");
    recordAnswered();
    if (right) markStepCorrect();
  }

  function selectGapMc(id: string) {
    if (!gapQ || gapResult !== "idle" || !gapQ.correctId) return;
    gradeMcPick(id, gapQ.correctId, setGapPick, setGapResult);
  }

  function completeOrder(right: boolean) {
    if (orderResult !== "idle") return;
    setOrderResult(right ? "right" : "wrong");
    recordAnswered();
    if (right) markStepCorrect();
  }

  function pickPassageBlank(blankId: string, optionId: string, right: boolean) {
    if (passageResults[blankId] || !passageQ) return;
    recordAnswered();
    const nextResults = {
      ...passageResults,
      [blankId]: right ? ("right" as const) : ("wrong" as const),
    };
    setPassagePicks((prev) => ({ ...prev, [blankId]: optionId }));
    setPassageResults(nextResults);
    const allDone = passageQ.blanks.every((b) => nextResults[b.id]);
    if (allDone && passageQ.blanks.every((b) => nextResults[b.id] === "right")) {
      markStepCorrect();
    }
  }

  function skipPassage() {
    advance();
  }

  function startDrill() {
    sessionGenRef.current += 1;
    setSessionDone(false);
    setDailyTaskQualified(true);
    practiceDailyCountedRef.current = false;
    setQuizByCardId({});
    quizLoadInFlightRef.current.clear();
    usedCorrectLabelsRef.current = new Set();
    correctCountRef.current = 0;
    answeredCountRef.current = 0;
    servedCountRef.current = 0;
    setLoadingCardId(null);
    setOpen(true);
    setWordIndex(0);
    const ordered = shuffleCards(cards);
    setDrillOrder(ordered);
    setStep("gap");
    setCorrectCount(0);
    resetStepState();
  }

  function closeDrill() {
    setOpen(false);
    onSessionEnd?.();
  }

  const total = cards.length;

  if (cards.length === 0) return null;
  const showLemma = activeStep === "sentence" && Boolean(sentenceQ);

  const stepLabel =
    activeStep === "context"
      ? t("flashcardDrillStepContext")
      : activeStep === "sentence"
        ? t("flashcardDrillStepSentence")
        : activeStep === "gap"
          ? gapQ && !gapUsesTypingInput(gapQ)
            ? t("flashcardDrillStepGapMc")
            : t("flashcardDrillStepGap")
          : activeStep === "order"
            ? t("flashcardDrillStepOrder")
            : t("flashcardDrillStepPassage");

  const showLauncherBar = !hideLauncher || open || sessionDone;

  return (
    <section
      className={`rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900 ${hideLauncher ? "" : "mb-5"}`}
    >
      {showLauncherBar ? (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {hideLauncher
              ? t("flashcardPracticeSessionTitle")
              : t("flashcardPracticeTitle")}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {open
              ? quizLoading || quizPending
                ? t("flashcardQuizLoading")
                : stepLabel
              : sessionDone
                ? dailyTaskQualified
                  ? t("flashcardPracticeSessionDone")
                  : fillTemplate(t("flashcardPracticeDailyIncomplete"), {
                      min: String(
                        Math.min(
                          PRACTICE_DAILY_MIN_ANSWERED,
                          drillCards.length || 1,
                        ),
                      ),
                    })
                : fillTemplate(t("flashcardPracticeSubtitle"), { total })}
          </p>
        </div>
        <div className="flex gap-2">
          {sessionDone && !open && !hideLauncher && (
            <span className="inline-flex items-center rounded-full bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              {t("flashcardPracticeSessionDone")}
            </span>
          )}
          {!open ? (
            !hideLauncher || sessionDone ? (
              <button
                type="button"
                onClick={startDrill}
                className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
              >
                {sessionDone
                  ? t("flashcardPracticeAgain")
                  : t("flashcardPracticeStart")}
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : null
          ) : (
            <button
              type="button"
              onClick={closeDrill}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label={t("cancelButton")}
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      ) : null}

      {open && current && (
        <div className="px-4 py-4">
          <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {fillTemplate(t("flashcardDailyReviewWord"), {
                i: wordIndex + 1,
                n: drillCards.length,
              })}
            </span>
            {quizReady && activeStep !== "passage" ? (
              <>
                <span className="text-zinc-300 dark:text-zinc-600" aria-hidden>
                  ·
                </span>
                <span>{stepLabel}</span>
              </>
            ) : null}
            {open ? (
              <>
                <span className="text-zinc-300 dark:text-zinc-600" aria-hidden>
                  ·
                </span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  {fillTemplate(t("flashcardPracticeScoreProgress"), {
                    correct: String(correctCount),
                    total: String(drillCards.length),
                  })}
                </span>
              </>
            ) : null}
          </p>
          {showLemma && sentenceQ ? (
            <p className="-mt-1 mb-3 text-sm text-zinc-500 dark:text-zinc-400">
              {sentenceQ.lemma}
            </p>
          ) : null}

          {(quizLoading || quizPending) && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t("flashcardQuizLoading")}
            </div>
          )}

          {quizReady && activeStep === "context" && contextQ && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {contextQ.prompt}
              </p>
              <ContextSentence
                sentence={contextQ.sentence}
                highlight={contextQ.highlight}
              />
              <OptionGrid
                options={contextQ.options}
                correctId={contextQ.correctId}
                pick={contextPick}
                onSelect={selectContext}
                result={contextResult}
                singleColumn
                t={t}
              />
              {contextResult !== "idle" && contextQ.contextClue ? (
                <p className="rounded-lg border border-amber-200/80 bg-amber-50/90 px-3 py-2 text-xs leading-relaxed text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                  <span className="font-semibold">{t("flashcardContextClue")}</span>{" "}
                  {contextQ.contextClue}
                </p>
              ) : null}
              <McStepActions
                revealed={contextResult !== "idle"}
                onNext={advance}
                nextLabel={t("flashcardDrillNext")}
              />
            </div>
          )}

          {quizReady && activeStep === "context" && !contextQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoContextSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {quizReady && activeStep === "sentence" && sentenceQ && (
            <DrillMcBlock
              prompt={sentenceQ.prompt}
              options={sentenceQ.options}
              correctId={sentenceQ.correctId}
              pick={sentencePick}
              onSelect={selectSentence}
              result={sentenceResult}
              onNext={advance}
              nextLabel={t("flashcardDrillNext")}
              optionClassName="text-left text-sm leading-relaxed"
              singleColumnOptions
            />
          )}

          {quizReady && activeStep === "sentence" && !sentenceQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoSentenceSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {quizReady && activeStep === "gap" && gapQ && current && (
            gapUsesTypingInput(gapQ) ? (
              <GapTypedStep
                gapQ={gapQ}
                card={current}
                gapAnswer={gapAnswer}
                setGapAnswer={setGapAnswer}
                gapResult={gapResult}
                onGrade={handleGapTypedGrade}
                onNext={advance}
                t={t}
              />
            ) : (
              <GapMcStep
                gapQ={gapQ}
                pick={gapPick}
                result={gapResult}
                onSelect={selectGapMc}
                onNext={advance}
                t={t}
              />
            )
          )}

          {quizReady && activeStep === "order" && orderQ && (
            <OrderPhraseStep
              orderQ={orderQ}
              picked={orderTokens}
              setPicked={setOrderTokens}
              result={orderResult}
              onComplete={completeOrder}
              onNext={advance}
              t={t}
            />
          )}

          {quizReady && activeStep === "order" && !orderQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoOrderSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {quizReady && activeStep === "passage" && passageQ && (
            <PassageClozeStep
              passageQ={passageQ}
              picks={passagePicks}
              results={passageResults}
              onPick={pickPassageBlank}
              onNext={advance}
              onSkip={skipPassage}
              t={t}
            />
          )}

          {quizReady && activeStep === "passage" && !passageQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoPassageSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {quizReady && activeStep === "gap" && !gapQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoGapSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}
        </div>
      )}

      {sessionDone && !open && !dailyTaskQualified && hideLauncher ? (
        <div className="border-t border-zinc-100 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          {fillTemplate(t("flashcardPracticeDailyIncomplete"), {
            min: String(
              Math.min(PRACTICE_DAILY_MIN_ANSWERED, drillCards.length || 1),
            ),
          })}
        </div>
      ) : null}

      {open && !current && (
        <div className="px-4 py-6 text-center text-sm text-zinc-500">
          <RotateCcw className="mx-auto mb-2 h-6 w-6" />
          {t("flashcardPracticeSessionDone")}
        </div>
      )}
    </section>
  );
}

function ContextSentence({
  sentence,
  highlight,
}: {
  sentence: string;
  highlight: string;
}) {
  const plain = sentence.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[|\]/g, "");
  const h = highlight.trim();
  const idx =
    h.length > 0 ? plain.toLowerCase().indexOf(h.toLowerCase()) : -1;

  return (
    <p className="rounded-lg border border-zinc-100 bg-zinc-50/90 px-3 py-3 text-base leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100">
      {idx >= 0 ? (
        <>
          {plain.slice(0, idx)}
          <mark className="rounded-sm bg-amber-200/90 px-0.5 font-semibold text-amber-950 underline decoration-amber-600 decoration-2 underline-offset-2 dark:bg-amber-400/25 dark:text-amber-50 dark:decoration-amber-400">
            {plain.slice(idx, idx + h.length)}
          </mark>
          {plain.slice(idx + h.length)}
        </>
      ) : (
        plain
      )}
    </p>
  );
}

function SkipStepMessage({
  message,
  onContinue,
  continueLabel,
}: {
  message: string;
  onContinue: () => void;
  continueLabel: string;
}) {
  return (
    <p className="text-sm text-zinc-500">
      {message}
      <button
        type="button"
        onClick={onContinue}
        className="ml-2 font-medium text-zinc-800 underline dark:text-zinc-200"
      >
        {continueLabel}
      </button>
    </p>
  );
}

function OptionGrid({
  options,
  correctId,
  pick,
  onSelect,
  result,
  optionClassName = "",
  singleColumn = false,
  t,
}: {
  options: AiQuizOption[];
  correctId: string;
  pick: string | null;
  onSelect: (id: string) => void;
  result: "idle" | "right" | "wrong";
  optionClassName?: string;
  singleColumn?: boolean;
  t: (key: import("@/lib/i18n").TranslationKey) => string;
}) {
  const revealed = result !== "idle";

  return (
    <ul
      className={`grid gap-2 ${singleColumn ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}
    >
      {options.map((opt) => {
        const isCorrect = opt.id === correctId;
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
          } else {
            boxClass =
              "border-zinc-200 bg-zinc-50/80 dark:border-zinc-700 dark:bg-zinc-900/50";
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
              className={`w-full rounded-lg border px-3 py-2.5 text-left transition ${optionClassName} ${boxClass} ${
                revealed ? "cursor-default" : "hover:border-zinc-400"
              }`}
            >
              <span className="block whitespace-normal break-words text-sm leading-relaxed text-zinc-800 dark:text-zinc-100">
                {opt.label}
              </span>
              {revealed && opt.explanation ? (
                <QuizOptionFeedback
                  gloss={opt.feedbackGloss}
                  summary={opt.explanation}
                  detail={opt.explanationDetail}
                  reasonType={isCorrect ? undefined : opt.reasonType}
                  tone={
                    isCorrect
                      ? "correct"
                      : isPick
                        ? "wrong-pick"
                        : "muted"
                  }
                  t={t}
                />
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function McStepActions({
  revealed,
  onNext,
  nextLabel,
}: {
  revealed: boolean;
  onNext: () => void;
  nextLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {revealed ? (
        <button
          type="button"
          onClick={onNext}
          className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          {nextLabel}
          <ChevronRight className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );
}

function DrillMcBlock({
  prompt,
  promptDetail,
  options,
  correctId,
  pick,
  onSelect,
  result,
  onNext,
  nextLabel,
  optionClassName = "",
  singleColumnOptions = false,
}: {
  prompt: string;
  promptDetail?: string;
  options: { id: string; label: string; explanation?: string }[];
  correctId: string;
  pick: string | null;
  onSelect: (id: string) => void;
  result: "idle" | "right" | "wrong";
  onNext: () => void;
  nextLabel: string;
  optionClassName?: string;
  singleColumnOptions?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {prompt}
      </p>
      {promptDetail ? (
        <p className="rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
          {promptDetail}
        </p>
      ) : null}
      <OptionGrid
        options={options}
        correctId={correctId}
        pick={pick}
        onSelect={onSelect}
        result={result}
        optionClassName={optionClassName}
        singleColumn={singleColumnOptions}
        t={t}
      />
      <McStepActions
        revealed={result !== "idle"}
        onNext={onNext}
        nextLabel={nextLabel}
      />
    </div>
  );
}
