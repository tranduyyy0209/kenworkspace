"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Loader2, RotateCcw, X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import { FlashcardMcOption } from "@/components/flashcards/FlashcardMcOption";
import type { AiQuizOption } from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import {
  buildInstantPracticeQuiz,
  fetchCardQuiz,
} from "@/lib/flashcard-fetch-quiz";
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
import { FlashcardDrillHeadword } from "@/components/flashcards/FlashcardDrillHeadword";
import { FlashcardPracticeWriteStep } from "@/components/flashcards/FlashcardPracticeWriteStep";
import {
  FLASHCARD_DRILL_BODY_CLASS,
  FLASHCARD_DRILL_PROMPT_CLASS,
} from "@/lib/flashcard-display";
import { ensureEnglishContextOptions } from "@/lib/flashcard-context-options-en";
import {
  normalizeQuizSentence,
  resolveHighlightSpan,
} from "@/lib/flashcard-context-highlight";
import { compactQuizSessionKey } from "@/lib/flashcard-quiz-session-key";
import {
  PRACTICE_DAILY_MIN_ANSWERED,
  capPracticeDistractorPool,
  plannedPracticeRoundSteps,
  rememberPracticeRoundCardIds,
  type PracticeSlot,
} from "@/lib/flashcard-practice-session";
import { drillStepShowsHeadword } from "@/lib/flashcard-quiz-practice";

type Props = {
  slots: PracticeSlot[];
  /** Full library for distractors / pool hints (hub passes all saved cards). */
  distractorPool?: Flashcard[];
  /** Hide per-set practice launcher; use global Practice hub instead. */
  hideLauncher?: boolean;
  /** Start drill immediately (hub mode). */
  autoStart?: boolean;
  /** Hub / daily task: one random step per word (~10 questions per round). */
  oneQuestionPerWord?: boolean;
  /** Slots required for daily task (defaults to min(10, session length)). */
  dailyMinSteps?: number;
  /** Unique per hub round — fresh AI quiz variation. */
  roundSeed?: string;
  /** Hub: rebuild word list + remount (not just reshuffle the same 20). */
  onNewRound?: () => void;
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

function shuffleSlots(slots: PracticeSlot[]): PracticeSlot[] {
  const a = [...slots];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Slot index distinguishes the same card if it ever appears twice in one round. */
function quizSlotKey(cardId: string, index: number): string {
  return `${cardId}@${index}`;
}

export function FlashcardDailyReview({
  slots,
  distractorPool,
  hideLauncher = false,
  autoStart = false,
  oneQuestionPerWord = false,
  dailyMinSteps: dailyMinStepsProp,
  roundSeed = "0",
  onNewRound,
  onSessionEnd,
}: Props) {
  const { t } = useI18n();
  const { counters } = useDailyTasks();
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
  const [dailyTaskQualified, setDailyTaskQualified] = useState(false);
  const [drillSlots, setDrillSlots] = useState<PracticeSlot[]>([]);
  const [quizByCardId, setQuizByCardId] = useState<Record<string, AiCardQuiz>>(
    {},
  );
  const [loadingCardId, setLoadingCardId] = useState<string | null>(null);
  const quizLoadInFlightRef = useRef(new Set<string>());
  const quizAiFailedRef = useRef(new Set<string>());
  const quizByCardIdRef = useRef(quizByCardId);
  quizByCardIdRef.current = quizByCardId;
  const sessionGenRef = useRef(0);
  const autoStartedRef = useRef(false);
  const practiceDailyCountedRef = useRef(false);
  const usedCorrectLabelsRef = useRef(new Set<string>());
  const correctCountRef = useRef(0);
  const completedSlotIndicesRef = useRef(new Set<number>());
  const skippedSlotRef = useRef(false);
  const currentCardIdRef = useRef<string | null>(null);

  const dailyMinSteps =
    dailyMinStepsProp ??
    Math.min(PRACTICE_DAILY_MIN_ANSWERED, slots.length || 1);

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
    setQuizByCardId((prev) => ({ ...prev, [slotKey]: prepared }));
    return prepared;
  }

  const sessionSlots = drillSlots.length > 0 ? drillSlots : slots;
  const slotIdsKey = useMemo(
    () => slots.map((s) => `${s.kind}:${s.card.id}`).join(","),
    [slots],
  );
  const pool = useMemo(
    () =>
      capPracticeDistractorPool(
        distractorPool ?? slots.map((s) => s.card),
      ),
    [distractorPool, slotIdsKey],
  );
  const currentSlot = sessionSlots[wordIndex] ?? null;
  const current = currentSlot?.card ?? null;
  const currentSlotKind = currentSlot?.kind ?? "quiz";
  currentCardIdRef.current = current?.id ?? null;
  const currentSlotKey = current
    ? quizSlotKey(current.id, wordIndex)
    : null;
  const currentQuiz = currentSlotKey
    ? quizByCardId[currentSlotKey]
    : undefined;
  const contextQ = currentQuiz?.context ?? null;
  const contextDisplay = useMemo(
    () => (contextQ ? ensureEnglishContextOptions(contextQ) : null),
    [contextQ],
  );
  const sentenceQ = currentQuiz?.sentence ?? null;
  const activeStep = resolveActiveDrillStep(step, currentQuiz);
  const gapQ = currentQuiz?.gap ?? null;
  const orderQ = currentQuiz?.order ?? null;
  const passageQ = currentQuiz?.passage ?? null;
  const isWriteSlot = currentSlotKind === "write";
  const quizReady =
    isWriteSlot ||
    (Boolean(currentQuiz) && quizStepKinds(currentQuiz!).length > 0);
  const quizLoading = Boolean(
    open &&
      current &&
      !isWriteSlot &&
      !quizReady &&
      loadingCardId === current.id,
  );
  const quizPending = Boolean(
    open && current && !isWriteSlot && !quizReady && !quizLoading,
  );
  function syncStepToQuiz(prepared: AiCardQuiz) {
    const steps = quizStepKinds(prepared);
    if (steps.length === 0) return;
    setStep((prev) =>
      steps.includes(prev) ? prev : firstStepForQuiz(prepared),
    );
  }

  function finishCurrentSlot() {
    const i = wordIndex;
    const wasSkipped = skippedSlotRef.current;
    skippedSlotRef.current = false;
    if (completedSlotIndicesRef.current.has(i)) return;
    completedSlotIndicesRef.current.add(i);
    if (wasSkipped) return;
    reportVocabPracticeProgress();
  }

  function onDailyPracticeCounterUpdate(value: number, completed: boolean) {
    if (completed || value >= dailyMinSteps) {
      practiceDailyCountedRef.current = true;
      setDailyTaskQualified(true);
      rememberPracticeRoundCardIds(
        sessionSlots.map((s) => s.card.id),
      );
    }
  }

  function reportVocabPracticeProgress() {
    void import("@/components/daily-tasks/daily-tasks-auto-detect").then(
      async ({ incrementVocabPracticeCounter }) => {
        const data = await incrementVocabPracticeCounter();
        if (data) onDailyPracticeCounterUpdate(data.value, data.completed);
      },
    );
  }

  useEffect(() => {
    const today = counters.vocab_practice ?? 0;
    if (today >= dailyMinSteps) {
      practiceDailyCountedRef.current = true;
      setDailyTaskQualified(true);
    }
  }, [counters.vocab_practice, dailyMinSteps]);

  function seedInstantQuizzesForSlots(
    orderedSlots: PracticeSlot[],
  ): Record<string, AiCardQuiz> {
    const map: Record<string, AiCardQuiz> = {};
    orderedSlots.forEach((slot, index) => {
      if (slot.kind !== "quiz") return;
      const slotKey = quizSlotKey(slot.card.id, index);
      const instant = buildInstantPracticeQuiz(slot.card, pool, {
        avoidCorrectLabels: oneQuestionPerWord
          ? usedCorrectLabelsRef.current
          : undefined,
        oneQuestionPerWord,
      });
      if (quizStepKinds(instant).length > 0) {
        map[slotKey] = instant;
      }
    });
    return map;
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
    if (quizAiFailedRef.current.has(slotKey)) return;

    const existing = quizByCardIdRef.current[slotKey];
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

    const instant = buildInstantPracticeQuiz(card, pool, {
      avoidCorrectLabels: oneQuestionPerWord
        ? usedCorrectLabelsRef.current
        : undefined,
      oneQuestionPerWord,
    });
    const hasInstant = quizStepKinds(instant).length > 0;
    if (hasInstant) {
      storeQuizForSlot(slotKey, instant, gen, card);
      if (
        !opts?.prefetch &&
        card.id === currentCardIdRef.current &&
        slotIndex === wordIndex
      ) {
        syncStepToQuiz(instant);
      }
    }

    quizLoadInFlightRef.current.add(slotKey);
    const isCurrentSlot =
      !opts?.prefetch &&
      card.id === currentCardIdRef.current &&
      slotIndex === wordIndex;
    if (isCurrentSlot) {
      if (!hasInstant) setLoadingCardId(id);
      else setLoadingCardId(null);
    }

    void fetchCardQuiz(card, pool, {
      fresh: true,
      practiceFast: true,
      sessionKey: compactQuizSessionKey({
        roundSeed,
        gen,
        slotIndex,
        cardId: id,
      }),
    })
      .then(({ quiz, source }) => {
        if (gen !== sessionGenRef.current) return;
        if (source === "fallback" && hasInstant) return;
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
        if (gen !== sessionGenRef.current) return;
        const existing = quizByCardIdRef.current[slotKey];
        if (existing && quizStepKinds(existing).length > 0) return;
        quizAiFailedRef.current.add(slotKey);
        if (
          !opts?.prefetch &&
          card.id === currentCardIdRef.current &&
          slotIndex === wordIndex
        ) {
          skipEmptyCard();
        }
      });
  }

  useEffect(() => {
    if (!open || !current || isWriteSlot) return;
    loadQuizForCard(current, wordIndex);
    for (let offset = 1; offset <= 2; offset += 1) {
      const i = wordIndex + offset;
      const slot = sessionSlots[i];
      if (slot?.kind === "quiz") {
        loadQuizForCard(slot.card, i, { prefetch: true });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prefetch next 2 quiz slots only
  }, [
    open,
    current?.id,
    wordIndex,
    slotIdsKey,
    isWriteSlot,
    roundSeed,
    sessionSlots.length,
  ]);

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
     
  }, [open, currentQuiz, quizLoading, step]);

  useEffect(() => {
    if (!autoStart || autoStartedRef.current || slots.length === 0) return;
    autoStartedRef.current = true;
    startDrill();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when hub mounts
  }, [autoStart, slots.length]);

  function skipEmptyCard() {
    finishCurrentSlot();
    if (wordIndex + 1 < sessionSlots.length) {
      const nextSlot = sessionSlots[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      if (nextSlot.kind === "quiz") {
        const nextQuiz =
          quizByCardId[quizSlotKey(nextSlot.card.id, wordIndex + 1)];
        setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "gap");
      }
      resetStepState();
      return;
    }
    completePracticeRound();
  }

  function completePracticeRound() {
    finishCurrentSlot();
    setOpen(false);
    setWordIndex(0);
    setStep("gap");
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

  function goToNextSlot() {
    finishCurrentSlot();
    if (wordIndex + 1 < sessionSlots.length) {
      const nextSlot = sessionSlots[wordIndex + 1]!;
      setWordIndex(wordIndex + 1);
      if (nextSlot.kind === "quiz") {
        const nextQuiz =
          quizByCardId[quizSlotKey(nextSlot.card.id, wordIndex + 1)];
        setStep(nextQuiz ? firstStepForQuiz(nextQuiz) : "gap");
      }
      resetStepState();
      return;
    }
    completePracticeRound();
  }

  function advance() {
    if (!current) return;

    if (currentSlotKind === "write") {
      goToNextSlot();
      return;
    }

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

    goToNextSlot();
  }

  function handleWriteComplete(result: { countsAsCorrect: boolean }) {
    if (result.countsAsCorrect) {
      correctCountRef.current += 1;
      setCorrectCount(correctCountRef.current);
    }
    advance();
  }

  function gradeMcPick(
    pick: string,
    correctId: string,
    setPick: (id: string) => void,
    setResult: (r: "right" | "wrong") => void,
  ) {
    skippedSlotRef.current = false;
    setPick(pick);
    const right = pick === correctId;
    setResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function selectContext(id: string) {
    if (!contextDisplay || contextResult !== "idle") return;
    gradeMcPick(id, contextDisplay.correctId, setContextPick, setContextResult);
  }

  function selectSentence(id: string) {
    if (!sentenceQ || sentenceResult !== "idle") return;
    gradeMcPick(id, sentenceQ.correctId, setSentencePick, setSentenceResult);
  }

  function handleGapTypedGrade() {
    if (!current || !gapQ || gapResult !== "idle") return;
    if (!gapAnswer.trim()) return;
    skippedSlotRef.current = false;
    const right = gradeGapTyped(gapQ, current, gapAnswer);
    setGapResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function selectGapMc(id: string) {
    if (!gapQ || gapResult !== "idle" || !gapQ.correctId) return;
    gradeMcPick(id, gapQ.correctId, setGapPick, setGapResult);
  }

  function completeOrder(right: boolean) {
    if (orderResult !== "idle") return;
    skippedSlotRef.current = false;
    setOrderResult(right ? "right" : "wrong");
    if (right) markStepCorrect();
  }

  function pickPassageBlank(blankId: string, optionId: string, right: boolean) {
    if (passageResults[blankId] || !passageQ) return;
    skippedSlotRef.current = false;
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
    skippedSlotRef.current = true;
    advance();
  }

  function skipGap() {
    skippedSlotRef.current = true;
    advance();
  }

  function skipOrder() {
    skippedSlotRef.current = true;
    setOrderTokens([]);
    setOrderResult("idle");
    advance();
  }

  function skipWrite() {
    skippedSlotRef.current = true;
    goToNextSlot();
  }

  function skipQuizStep() {
    skippedSlotRef.current = true;
    advance();
  }

  function handlePracticeAgain() {
    if (hideLauncher && onNewRound) {
      onNewRound();
      return;
    }
    startDrill();
  }

  function startDrill() {
    sessionGenRef.current += 1;
    setSessionDone(false);
    const todayCount = counters.vocab_practice ?? 0;
    setDailyTaskQualified(todayCount >= dailyMinSteps);
    practiceDailyCountedRef.current = todayCount >= dailyMinSteps;
    quizLoadInFlightRef.current.clear();
    quizAiFailedRef.current.clear();
    usedCorrectLabelsRef.current = new Set();
    correctCountRef.current = 0;
    completedSlotIndicesRef.current = new Set();
    setLoadingCardId(null);
    const shuffled = shuffleSlots(slots);
    const instantQuizzes = seedInstantQuizzesForSlots(shuffled);
    setQuizByCardId(instantQuizzes);
    setDrillSlots(shuffled);
    const firstSlot = shuffled[0];
    if (firstSlot?.kind === "quiz") {
      const firstQuiz =
        instantQuizzes[quizSlotKey(firstSlot.card.id, 0)];
      setStep(firstQuiz ? firstStepForQuiz(firstQuiz) : "gap");
    } else {
      setStep("gap");
    }
    setOpen(true);
    setWordIndex(0);
    setCorrectCount(0);
    resetStepState();
  }

  function closeDrill() {
    setOpen(false);
    onSessionEnd?.();
  }

  if (slots.length === 0) return null;
  const stepLabel = isWriteSlot
    ? t("flashcardDrillStepWrite")
    : activeStep === "context"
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

  const progressPct =
    sessionSlots.length > 0
      ? Math.round((wordIndex / sessionSlots.length) * 100)
      : 0;

  return (
    <section
      className={
        hideLauncher
          ? "overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-[0_1px_3px_rgba(0,0,0,0.06)] dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-none"
          : "mb-5 rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-900"
      }
    >
      {showLauncherBar ? (
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 ${
          hideLauncher ? "px-5 py-4 sm:px-6" : "px-4 py-3"
        }`}
      >
        <div>
          <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {hideLauncher
              ? t("flashcardPracticeSessionTitle")
              : t("flashcardPracticeTitle")}
          </p>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            {open
              ? !isWriteSlot && !quizReady && (quizLoading || quizPending)
                ? t("flashcardQuizLoading")
                : stepLabel
              : sessionDone
                ? dailyTaskQualified
                  ? t("flashcardPracticeSessionDone")
                  : fillTemplate(t("flashcardPracticeDailyIncomplete"), {
                      min: String(dailyMinSteps),
                      total: String(sessionSlots.length || dailyMinSteps),
                    })
                : fillTemplate(t("flashcardPracticeHubSubtitle"), {
                    round: String(
                      plannedPracticeRoundSteps(
                        sessionSlots.length || dailyMinSteps,
                      ),
                    ),
                    daily: String(dailyMinSteps),
                  })}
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
                onClick={handlePracticeAgain}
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

      {open && hideLauncher ? (
        <div
          className="h-1 bg-zinc-100 dark:bg-zinc-800"
          role="progressbar"
          aria-valuenow={progressPct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-emerald-500/90 transition-[width] duration-300 ease-out dark:bg-emerald-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : null}

      {open && current && (
        <div
          className={
            hideLauncher ? "w-full px-5 py-5 sm:px-6 lg:px-8" : "px-4 py-4"
          }
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-medium text-zinc-800 dark:text-zinc-200">
              {fillTemplate(t("flashcardDailyReviewWord"), {
                i: wordIndex + 1,
                n: sessionSlots.length,
              })}
            </span>
            <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
              {fillTemplate(t("flashcardPracticeScoreProgress"), {
                correct: String(correctCount),
                total: String(sessionSlots.length),
              })}
            </span>
          </div>
          {!isWriteSlot &&
          current &&
          quizReady &&
          drillStepShowsHeadword(activeStep) ? (
            <FlashcardDrillHeadword card={current} className="mb-4" />
          ) : null}

          {isWriteSlot ? (
            <FlashcardPracticeWriteStep
              key={`write-${current.id}-${wordIndex}`}
              card={current}
              onComplete={handleWriteComplete}
              onSkip={skipWrite}
            />
          ) : null}

          {!isWriteSlot && !quizReady && (quizLoading || quizPending) && (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t("flashcardQuizLoading")}
            </div>
          )}

          {!isWriteSlot && quizReady && activeStep === "context" && contextDisplay && (
            <div className="space-y-4">
              <p className={FLASHCARD_DRILL_PROMPT_CLASS}>{contextDisplay.prompt}</p>
              <ContextSentence
                sentence={contextDisplay.sentence}
                highlight={contextDisplay.highlight}
                lemmaHint={current?.word}
              />
              <OptionGrid
                options={contextDisplay.options}
                correctId={contextDisplay.correctId}
                pick={contextPick}
                onSelect={selectContext}
                result={contextResult}
                singleColumn
                t={t}
              />
              <McStepActions
                revealed={contextResult !== "idle"}
                onNext={advance}
                nextLabel={t("flashcardDrillNext")}
                onSkip={contextResult === "idle" ? skipQuizStep : undefined}
                skipLabel={t("flashcardSkipContext")}
              />
            </div>
          )}

          {!isWriteSlot && quizReady && activeStep === "context" && !contextQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoContextSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "sentence" && sentenceQ && (
            <DrillMcBlock
              prompt={sentenceQ.prompt}
              options={sentenceQ.options}
              correctId={sentenceQ.correctId}
              pick={sentencePick}
              onSelect={selectSentence}
              result={sentenceResult}
              onNext={advance}
              nextLabel={t("flashcardDrillNext")}
              onSkip={sentenceResult === "idle" ? skipQuizStep : undefined}
              skipLabel={t("flashcardSkipSentencePick")}
              optionClassName="text-left text-sm leading-relaxed"
              singleColumnOptions
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "sentence" && !sentenceQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoSentenceSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "gap" && gapQ && current && (
            gapUsesTypingInput(gapQ) ? (
              <GapTypedStep
                gapQ={gapQ}
                card={current}
                gapAnswer={gapAnswer}
                setGapAnswer={setGapAnswer}
                gapResult={gapResult}
                onGrade={handleGapTypedGrade}
                onNext={advance}
                onSkip={skipGap}
                t={t}
              />
            ) : (
              <GapMcStep
                gapQ={gapQ}
                pick={gapPick}
                result={gapResult}
                onSelect={selectGapMc}
                onNext={advance}
                onSkip={gapResult === "idle" ? skipGap : undefined}
                t={t}
              />
            )
          )}

          {!isWriteSlot && quizReady && activeStep === "order" && orderQ && (
            <OrderPhraseStep
              orderQ={orderQ}
              picked={orderTokens}
              setPicked={setOrderTokens}
              result={orderResult}
              onComplete={completeOrder}
              onNext={advance}
              onSkip={skipOrder}
              t={t}
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "order" && !orderQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoOrderSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "passage" && passageQ && (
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

          {!isWriteSlot && quizReady && activeStep === "passage" && !passageQ && currentQuiz && (
            <SkipStepMessage
              message={t("flashcardNoPassageSkip")}
              onContinue={advance}
              continueLabel={t("flashcardContinue")}
            />
          )}

          {!isWriteSlot && quizReady && activeStep === "gap" && !gapQ && currentQuiz && (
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
            min: String(dailyMinSteps),
            total: String(sessionSlots.length || dailyMinSteps),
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
  lemmaHint,
}: {
  sentence: string;
  highlight: string;
  lemmaHint?: string;
}) {
  const plain = normalizeQuizSentence(sentence);
  const span = resolveHighlightSpan(plain, highlight, lemmaHint);

  return (
    <blockquote className="relative rounded-xl border border-zinc-200/80 bg-zinc-50/60 py-3.5 pl-5 pr-4 text-[15px] leading-[1.65] text-zinc-700 dark:border-zinc-700/80 dark:bg-zinc-800/40 dark:text-zinc-200">
      <span
        className="pointer-events-none absolute bottom-3 left-0 top-3 w-0.5 rounded-full bg-zinc-300 dark:bg-zinc-600"
        aria-hidden
      />
      {span ? (
        <>
          {plain.slice(0, span.start)}
          <span className="rounded-sm bg-amber-200/70 px-0.5 font-semibold text-zinc-900 [box-decoration-break:clone] [-webkit-box-decoration-break:clone] dark:bg-amber-400/25 dark:text-amber-50">
            {span.text}
          </span>
          {plain.slice(span.end)}
        </>
      ) : (
        plain
      )}
    </blockquote>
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
  t: _t,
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
      className={`grid gap-2.5 ${singleColumn ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"}`}
    >
      {options.map((opt) => {
        const isCorrect = opt.id === correctId;
        const isPick = pick === opt.id;
        let boxClass =
          "border-zinc-200/90 bg-white dark:border-zinc-600/80 dark:bg-zinc-900/50";
        if (revealed) {
          if (isCorrect) {
            boxClass =
              "border-emerald-400/90 bg-emerald-50/80 ring-1 ring-emerald-200/60 dark:border-emerald-600 dark:bg-emerald-950/35 dark:ring-emerald-900/40";
          } else if (isPick) {
            boxClass =
              "border-red-300/90 bg-red-50/80 ring-1 ring-red-200/50 dark:border-red-500 dark:bg-red-950/30 dark:ring-red-900/30";
          } else {
            boxClass =
              "border-zinc-200/70 bg-zinc-50/60 opacity-80 dark:border-zinc-700 dark:bg-zinc-900/40";
          }
        } else if (isPick) {
          boxClass =
            "border-zinc-400 bg-zinc-50 ring-1 ring-zinc-200/80 dark:border-zinc-500 dark:bg-zinc-800 dark:ring-zinc-700";
        }

        return (
          <li key={opt.id} className="space-y-0">
            <FlashcardMcOption
              label={opt.label}
              explanation={opt.explanation}
              explanationDetail={opt.explanationDetail}
              microTip={opt.microTip}
              reasonType={opt.reasonType}
              revealed={revealed}
              isCorrect={isCorrect}
              isPick={isPick}
              boxClass={boxClass}
              optionClassName={optionClassName}
              labelClassName={`block whitespace-normal break-words ${FLASHCARD_DRILL_BODY_CLASS}`}
              disabled={revealed}
              onSelect={() => onSelect(opt.id)}
            />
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
  onSkip,
  skipLabel,
}: {
  revealed: boolean;
  onNext: () => void;
  nextLabel: string;
  onSkip?: () => void;
  skipLabel?: string;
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
      {onSkip ? (
        <button
          type="button"
          onClick={onSkip}
          disabled={revealed}
          className="text-sm text-zinc-500 underline-offset-2 hover:underline disabled:opacity-40"
        >
          {skipLabel}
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
  onSkip,
  skipLabel,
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
  onSkip?: () => void;
  skipLabel?: string;
  optionClassName?: string;
  singleColumnOptions?: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <p className={FLASHCARD_DRILL_PROMPT_CLASS}>{prompt}</p>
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
        onSkip={onSkip}
        skipLabel={skipLabel}
      />
    </div>
  );
}
