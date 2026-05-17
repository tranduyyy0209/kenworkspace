"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Loader2, RotateCcw, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import type { Flashcard } from "@/lib/flashcard-storage";
import { fetchCardQuiz } from "@/lib/flashcard-fetch-quiz";
import {
  aiContextDisplaySentence,
  type AiCardQuiz,
} from "@/lib/flashcard-quiz-ai";
import { fillTemplate } from "@/lib/fill-template";
import { gapHasMcOptions } from "@/lib/flashcard-gap-mc";
import {
  gapExpectedAnswer,
  gapTypedAnswerCorrect,
} from "@/lib/flashcard-quiz";

type Props = {
  cards: Flashcard[];
  /** Hide per-set practice launcher; use global Practice hub instead. */
  hideLauncher?: boolean;
  /** Start drill immediately (hub mode). */
  autoStart?: boolean;
  onSessionEnd?: () => void;
};

type DrillStep = "context" | "sentence" | "gap";

function quizSteps(quiz: AiCardQuiz): DrillStep[] {
  const steps: DrillStep[] = [];
  if (quiz.context) steps.push("context");
  if (quiz.sentence) steps.push("sentence");
  if (quiz.gap) steps.push("gap");
  return steps;
}

function firstStepForQuiz(quiz: AiCardQuiz): DrillStep {
  return quizSteps(quiz)[0] ?? "context";
}

function nextStepAfterQuiz(
  quiz: AiCardQuiz,
  currentStep: DrillStep,
): DrillStep | "next-word" {
  const steps = quizSteps(quiz);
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

export function FlashcardDailyReview({
  cards,
  hideLauncher = false,
  autoStart = false,
  onSessionEnd,
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [wordIndex, setWordIndex] = useState(0);
  const [step, setStep] = useState<DrillStep>("context");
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
  const [correctCount, setCorrectCount] = useState(0);
  const [sessionDone, setSessionDone] = useState(false);
  const [drillOrder, setDrillOrder] = useState<Flashcard[]>([]);
  const [quizByCardId, setQuizByCardId] = useState<Record<string, AiCardQuiz>>(
    {},
  );
  const [loadingCardId, setLoadingCardId] = useState<string | null>(null);
  const quizLoadStartedRef = useRef(new Set<string>());
  const autoStartedRef = useRef(false);
  const practiceDailyCountedRef = useRef(false);

  const pool = cards;
  const drillCards = drillOrder.length > 0 ? drillOrder : cards;
  const cardIdsKey = useMemo(
    () => cards.map((c) => c.id).join(","),
    [cards],
  );
  const current = drillCards[wordIndex] ?? null;
  const currentQuiz = current ? quizByCardId[current.id] : undefined;
  const contextQ = currentQuiz?.context ?? null;
  const sentenceQ = currentQuiz?.sentence ?? null;
  const gapQ = currentQuiz?.gap ?? null;
  const quizLoading = Boolean(
    open && current && loadingCardId === current.id && !currentQuiz,
  );

  useEffect(() => {
    if (!open || !current) return;
    const id = current.id;

    let cancelled = false;

    if (!quizLoadStartedRef.current.has(id)) {
      quizLoadStartedRef.current.add(id);
      setLoadingCardId(id);
      void fetchCardQuiz(current, pool)
        .then(({ quiz }) => {
          if (cancelled) return;
          setQuizByCardId((prev) => ({ ...prev, [id]: quiz }));
          if (quizSteps(quiz).length === 0) {
            setLoadingCardId((lid) => (lid === id ? null : lid));
            return;
          }
          setStep((prev) => {
            const steps = quizSteps(quiz);
            return steps.includes(prev) ? prev : firstStepForQuiz(quiz);
          });
        })
        .finally(() => {
          if (!cancelled) {
            setLoadingCardId((lid) => (lid === id ? null : lid));
          }
        });
    }

    const ordered =
      drillOrder.length > 0 ? drillOrder : cards;
    const next = ordered[wordIndex + 1];
    if (next && !quizLoadStartedRef.current.has(next.id)) {
      quizLoadStartedRef.current.add(next.id);
      void fetchCardQuiz(next, pool).then(({ quiz }) => {
        if (!cancelled) {
          setQuizByCardId((prev) => ({ ...prev, [next.id]: quiz }));
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [open, current?.id, wordIndex, cardIdsKey, drillOrder, cards]);

  useEffect(() => {
    if (!open || !current || !currentQuiz || quizLoading) return;
    if (quizSteps(currentQuiz).length === 0) {
      skipEmptyCard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- advance when loaded quiz is empty
  }, [open, current?.id, currentQuiz, quizLoading]);

  if (cards.length === 0) return null;

  function skipEmptyCard() {
    if (wordIndex + 1 < drillCards.length) {
      const nextCard = drillCards[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      const nextQuiz = quizByCardId[nextCard.id];
      setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "context");
      resetStepState();
      return;
    }
    setOpen(false);
    setWordIndex(0);
    setStep("context");
    setSessionDone(true);
    resetStepState();
  }

  function resetStepState() {
    setContextPick(null);
    setContextResult("idle");
    setSentencePick(null);
    setSentenceResult("idle");
    setGapAnswer("");
    setGapPick(null);
    setGapResult("idle");
  }

  function markStepCorrect() {
    setCorrectCount((c) => c + 1);
  }

  function nextStepAfter(currentStep: DrillStep): DrillStep | "next-word" {
    if (!currentQuiz) return "next-word";
    return nextStepAfterQuiz(currentQuiz, currentStep);
  }

  function advance() {
    if (!current) return;

    if (currentQuiz && quizSteps(currentQuiz).length === 0) {
      skipEmptyCard();
      return;
    }

    const next = nextStepAfter(step);
    if (next !== "next-word") {
      setStep(next);
      resetStepState();
      return;
    }

    if (wordIndex + 1 < drillCards.length) {
      const nextCard = drillCards[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      const nextQuiz = quizByCardId[nextCard.id];
      setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "context");
      resetStepState();
      return;
    }

    setOpen(false);
    setWordIndex(0);
    setStep("context");
    setSessionDone(true);
    resetStepState();
  }

  function handleContextSubmit() {
    if (!current || !contextQ || !contextPick) return;
    const right = contextPick === contextQ.correctId;
    setContextResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function handleSentenceSubmit() {
    if (!current || !sentenceQ || !sentencePick) return;
    const right = sentencePick === sentenceQ.correctId;
    setSentenceResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function handleGapSubmit() {
    if (!current || !gapQ) return;
    if (gapHasMcOptions(gapQ)) {
      if (!gapPick) return;
      const right = gapPick === gapQ.correctId;
      setGapResult(right ? "right" : "wrong");
      if (right) markStepCorrect();
      return;
    }
    if (!gapAnswer.trim()) return;
    const right = gapTypedAnswerCorrect(gapAnswer, gapQ, current);
    setGapResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function selectGap(id: string) {
    setGapPick(id);
    if (gapResult === "wrong") setGapResult("idle");
  }

  function selectContext(id: string) {
    setContextPick(id);
    if (contextResult === "wrong") setContextResult("idle");
  }

  function selectSentence(id: string) {
    setSentencePick(id);
    if (sentenceResult === "wrong") setSentenceResult("idle");
  }

  function skipContext() {
    const next = nextStepAfter("context");
    if (next === "next-word") advance();
    else {
      setStep(next);
      resetStepState();
    }
  }

  function skipSentence() {
    const next = nextStepAfter("sentence");
    if (next === "next-word") advance();
    else {
      setStep(next);
      resetStepState();
    }
  }

  function startDrill() {
    setSessionDone(false);
    practiceDailyCountedRef.current = false;
    setQuizByCardId({});
    quizLoadStartedRef.current.clear();
    setLoadingCardId(null);
    setOpen(true);
    setWordIndex(0);
    const ordered = shuffleCards(cards);
    setDrillOrder(ordered);
    setStep("context");
    setCorrectCount(0);
    resetStepState();
  }

  function closeDrill() {
    setOpen(false);
    onSessionEnd?.();
  }

  useEffect(() => {
    if (!autoStart || autoStartedRef.current || cards.length === 0) return;
    autoStartedRef.current = true;
    startDrill();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when hub mounts
  }, [autoStart, cards.length]);

  useEffect(() => {
    if (!sessionDone || practiceDailyCountedRef.current) return;
    practiceDailyCountedRef.current = true;
    void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
      ({ incrementVocabPracticeCounter }) => incrementVocabPracticeCounter(),
    );
  }, [sessionDone]);

  const total = cards.length;
  const showLemma = step === "sentence" && Boolean(sentenceQ);
  const gapMc = gapHasMcOptions(gapQ);

  const stepLabel =
    step === "context"
      ? t("flashcardDrillStepContext")
      : step === "sentence"
        ? t("flashcardDrillStepSentence")
        : t("flashcardDrillStepGap");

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
              ? quizLoading
                ? t("flashcardQuizLoading")
                : stepLabel
              : sessionDone
                ? t("flashcardPracticeSessionDone")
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
            <span className="text-zinc-300 dark:text-zinc-600" aria-hidden>
              ·
            </span>
            <span>{stepLabel}</span>
            {correctCount > 0 ? (
              <>
                <span className="text-zinc-300 dark:text-zinc-600" aria-hidden>
                  ·
                </span>
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  {fillTemplate(t("flashcardPracticeScoreCorrect"), {
                    count: correctCount,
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

          {quizLoading && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t("flashcardQuizLoading")}
            </div>
          )}

          {!quizLoading && step === "context" && contextQ && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {contextQ.prompt}
              </p>
              <ContextSentence text={aiContextDisplaySentence(contextQ)} />
              <OptionGrid
                options={contextQ.options}
                correctId={contextQ.correctId}
                pick={contextPick}
                onSelect={selectContext}
                result={contextResult}
              />
              <div className="flex flex-wrap gap-2">
                {contextResult === "right" ? (
                  <button
                    type="button"
                    onClick={advance}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {t("flashcardDrillNext")}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!contextPick}
                    onClick={handleContextSubmit}
                    className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {t("flashcardCheckAnswer")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={skipContext}
                  disabled={contextResult === "right"}
                  className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
                >
                  {t("flashcardSkipContext")}
                </button>
              </div>
              {contextResult === "wrong" && (
                <p className="text-sm text-red-600 dark:text-red-400">
                  {t("flashcardTryAgain")}
                </p>
              )}
              {contextResult === "right" && (
                <p className="text-sm text-emerald-600 dark:text-emerald-400">
                  {t("flashcardCorrect")}
                </p>
              )}
            </div>
          )}

          {!quizLoading && step === "context" && !contextQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoContextSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!quizLoading && step === "sentence" && sentenceQ && (
            <DrillMcBlock
              prompt={sentenceQ.prompt}
              options={sentenceQ.options}
              correctId={sentenceQ.correctId}
              pick={sentencePick}
              onSelect={selectSentence}
              result={sentenceResult}
              onSubmit={handleSentenceSubmit}
              onNext={advance}
              onSkip={skipSentence}
              skipLabel={t("flashcardSkipSentencePick")}
              checkLabel={t("flashcardCheckAnswer")}
              nextLabel={t("flashcardDrillNext")}
              correctLabel={t("flashcardCorrect")}
              tryAgainLabel={t("flashcardTryAgain")}
              optionClassName="text-left text-sm leading-snug"
            />
          )}

          {!quizLoading && step === "sentence" && !sentenceQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoSentenceSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!quizLoading && step === "gap" && gapQ && current && gapMc && (
            <DrillMcBlock
              prompt={
                /type the missing/i.test(gapQ.prompt)
                  ? t("flashcardGapMcPrompt")
                  : gapQ.prompt || t("flashcardGapMcPrompt")
              }
              promptDetail={`${gapQ.before} ______ ${gapQ.after}`}
              options={gapQ.options}
              correctId={gapQ.correctId}
              pick={gapPick}
              onSelect={selectGap}
              result={gapResult}
              onSubmit={handleGapSubmit}
              onNext={advance}
              onSkip={advance}
              skipLabel={t("flashcardSkipGap")}
              checkLabel={t("flashcardCheckAnswer")}
              nextLabel={t("flashcardDrillNext")}
              correctLabel={t("flashcardCorrect")}
              tryAgainLabel={t("flashcardTryAgain")}
            />
          )}

          {!quizLoading && step === "gap" && gapQ && current && !gapMc && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {t("flashcardGapPrompt")}
              </p>
              <p className="text-base leading-relaxed text-zinc-800 dark:text-zinc-100">
                {gapQ.before}
                {gapResult === "right" ? (
                  <span className="mx-1 inline-block border-b-2 border-emerald-500/90 px-1 font-semibold text-emerald-800 dark:text-emerald-300">
                    {gapExpectedAnswer(gapQ, current)}
                  </span>
                ) : (
                  <input
                    type="text"
                    value={gapAnswer}
                    onChange={(e) => {
                      setGapAnswer(e.target.value);
                      if (gapResult === "wrong") setGapResult("idle");
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && gapAnswer.trim()) {
                        e.preventDefault();
                        handleGapSubmit();
                      }
                    }}
                    autoComplete="off"
                    spellCheck={false}
                    className={`mx-1 inline-block min-w-[6rem] max-w-[14rem] border-b-2 bg-transparent px-1 text-center font-semibold outline-none transition ${
                      gapResult === "wrong"
                        ? "border-red-400 text-red-800 dark:text-red-300"
                        : "border-amber-500/80 text-amber-900 dark:text-amber-200"
                    }`}
                    aria-label={t("flashcardGapPrompt")}
                  />
                )}
                {gapQ.after}
              </p>
              <div className="flex flex-wrap gap-2">
                {gapResult === "right" ? (
                  <button
                    type="button"
                    onClick={advance}
                    className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {t("flashcardDrillNext")}
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!gapAnswer.trim()}
                    onClick={handleGapSubmit}
                    className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
                  >
                    {t("flashcardCheckAnswer")}
                  </button>
                )}
                <button
                  type="button"
                  onClick={advance}
                  disabled={gapResult === "right"}
                  className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
                >
                  {t("flashcardSkipGap")}
                </button>
              </div>
              {gapResult === "wrong" && (
                <div className="space-y-1 text-sm text-red-600 dark:text-red-400">
                  <p>{t("flashcardTryAgain")}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">
                    {fillTemplate(t("flashcardGapHint"), {
                      answer: gapExpectedAnswer(gapQ, current),
                    })}
                  </p>
                </div>
              )}
              {gapResult === "right" && (
                <p className="text-sm text-emerald-600 dark:text-emerald-400">
                  {t("flashcardCorrect")}
                </p>
              )}
            </div>
          )}

          {!quizLoading && step === "gap" && !gapQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoGapSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}
        </div>
      )}

      {open && !current && (
        <div className="px-4 py-6 text-center text-sm text-zinc-500">
          <RotateCcw className="mx-auto mb-2 h-6 w-6" />
          {t("flashcardPracticeSessionDone")}
        </div>
      )}
    </section>
  );
}

function ContextSentence({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]|\*\*[^*]+\*\*)/g);
  return (
    <p className="rounded-lg border border-zinc-100 bg-zinc-50/90 px-3 py-3 text-base italic leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100">
      {parts.map((part, i) => {
        if (part.startsWith("[") && part.endsWith("]")) {
          return (
            <strong
              key={i}
              className="font-semibold not-italic text-zinc-900 dark:text-zinc-50"
            >
              {part.slice(1, -1)}
            </strong>
          );
        }
        if (part.startsWith("**") && part.endsWith("**")) {
          return (
            <strong
              key={i}
              className="font-semibold not-italic text-zinc-900 dark:text-zinc-50"
            >
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <span key={i}>{part}</span>;
      })}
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
}: {
  options: { id: string; label: string }[];
  correctId: string;
  pick: string | null;
  onSelect: (id: string) => void;
  result: "idle" | "right" | "wrong";
  optionClassName?: string;
}) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {options.map((opt) => {
        const selected = pick === opt.id;
        const showSelectedResult = result !== "idle" && selected;
        const showCorrectAfterWrong =
          result === "wrong" && opt.id === correctId;
        return (
          <li key={opt.id}>
            <button
              type="button"
              disabled={result === "right"}
              onClick={() => onSelect(opt.id)}
              className={`w-full rounded-lg border px-3 py-2.5 text-left text-sm transition ${optionClassName} ${
                showSelectedResult
                  ? opt.id === correctId
                    ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40"
                    : "border-red-400 bg-red-50 dark:bg-red-950/30"
                  : showCorrectAfterWrong
                    ? "border-emerald-500/80 bg-emerald-50/60 dark:bg-emerald-950/25"
                    : selected
                      ? "border-zinc-900 bg-zinc-50 dark:border-zinc-300 dark:bg-zinc-800"
                      : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-600"
              }`}
            >
              {opt.label}
            </button>
          </li>
        );
      })}
    </ul>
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
  onSubmit,
  onNext,
  onSkip,
  skipLabel,
  checkLabel,
  nextLabel,
  correctLabel,
  tryAgainLabel,
  optionClassName = "",
}: {
  prompt: string;
  promptDetail?: string;
  options: { id: string; label: string }[];
  correctId: string;
  pick: string | null;
  onSelect: (id: string) => void;
  result: "idle" | "right" | "wrong";
  onSubmit: () => void;
  onNext: () => void;
  onSkip: () => void;
  skipLabel: string;
  checkLabel: string;
  nextLabel: string;
  correctLabel: string;
  tryAgainLabel: string;
  optionClassName?: string;
}) {
  return (
    <div className="space-y-3">
      <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
        {prompt}
      </p>
      {promptDetail && (
        <p className="rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300">
          {promptDetail}
        </p>
      )}
      <OptionGrid
        options={options}
        correctId={correctId}
        pick={pick}
        onSelect={onSelect}
        result={result}
        optionClassName={optionClassName}
      />
      <div className="flex flex-wrap gap-2">
        {result === "right" ? (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            {nextLabel}
            <ChevronRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            disabled={!pick}
            onClick={onSubmit}
            className="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {checkLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onSkip}
          disabled={result === "right"}
          className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-50"
        >
          {skipLabel}
        </button>
      </div>
      {result === "wrong" && (
        <p className="text-sm text-red-600 dark:text-red-400">{tryAgainLabel}</p>
      )}
      {result === "right" && (
        <p className="text-sm text-emerald-600 dark:text-emerald-400">
          {correctLabel}
        </p>
      )}
    </div>
  );
}
