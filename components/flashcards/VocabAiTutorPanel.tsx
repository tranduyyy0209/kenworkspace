"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import { ChevronRight, X } from "lucide-react";
import type { Flashcard } from "@/lib/flashcard-storage";
import { useDailyTasks } from "@/components/daily-tasks/daily-tasks-context";
import { useI18n } from "@/components/i18n-provider";
import { incrementVocabAiCounter } from "@/components/daily-tasks/daily-tasks-auto-detect";
import {
  flashcardHeadingParenthetical,
  resolveFlashcardIpa,
} from "@/lib/flashcard-display";
import { cardLemma } from "@/lib/flashcard-quiz";
import {
  buildVocabAiSessionKickoff,
  buildVocabAiTutorPreamble,
  buildVocabAiWordHandoff,
  flashcardToVocabAiWord,
  type VocabAiTutorWord,
} from "@/lib/vocab-ai-tutor-context";
import { enrichFlashcardForAiSpeak } from "@/lib/vocab-ai-enrich-client";
import {
  canIncrementVocabAiDaily,
  VOCAB_AI_COUNTER_KEY,
  VOCAB_AI_DAILY_TARGET,
} from "@/lib/vocab-ai-daily";
import { plainTextForSpeech } from "@/lib/english-speech";

const CallKenPage = dynamic(
  () =>
    import("@/features/call-ken/routes/index").then((m) => m.CallKenPage),
  {
    ssr: false,
    loading: () => (
      <div className="py-3 text-center text-[11px] text-zinc-500">…</div>
    ),
  },
);

export function VocabAiTutorPanel({
  open,
  onClose,
  sessionCards,
  onCardUpdated,
}: {
  open: boolean;
  onClose: () => void;
  sessionCards: Flashcard[];
  onCardUpdated?: (card: Flashcard) => void;
}) {
  const { t } = useI18n();
  const { counters } = useDailyTasks();
  const [wordIndex, setWordIndex] = useState(0);
  const [wordCountedForDaily, setWordCountedForDaily] = useState(false);
  const dailyCountedWordKeysRef = useRef<Set<string>>(new Set());
  const [speakWord, setSpeakWord] = useState<VocabAiTutorWord | null>(null);
  const [readyWordKey, setReadyWordKey] = useState<string | null>(null);
  const [realtimeMounted, setRealtimeMounted] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const enrichAbortRef = useRef<AbortController | null>(null);

  const vocabAiCount = counters[VOCAB_AI_COUNTER_KEY] ?? 0;
  const dailyGoalDone = !canIncrementVocabAiDaily(vocabAiCount);

  useEffect(() => {
    if (!open) return;
    setWordIndex(0);
    dailyCountedWordKeysRef.current = new Set();
    setWordCountedForDaily(false);
    setReadyWordKey(null);
    setSpeakWord(null);
    setRealtimeMounted(false);
  }, [open, sessionCards]);

  const currentCard = sessionCards[wordIndex] ?? null;
  const currentWordKey = currentCard?.id ?? `idx-${wordIndex}`;
  const multiWord = sessionCards.length > 1;
  const progress = useMemo(
    () => ({ index: wordIndex, total: sessionCards.length }),
    [wordIndex, sessionCards.length],
  );

  useEffect(() => {
    setWordCountedForDaily(dailyCountedWordKeysRef.current.has(currentWordKey));
  }, [currentWordKey]);

  useEffect(() => {
    if (!open || !currentCard) {
      setSpeakWord(null);
      setReadyWordKey(null);
      return;
    }

    const baseWord = flashcardToVocabAiWord(currentCard);
    setSpeakWord(baseWord);
    setReadyWordKey(currentWordKey);
    setRealtimeMounted(true);

    enrichAbortRef.current?.abort();
    const ac = new AbortController();
    enrichAbortRef.current = ac;
    setPreparing(true);

    void enrichFlashcardForAiSpeak(currentCard, ac.signal)
      .then(({ word, updated }) => {
        if (ac.signal.aborted) return;
        setSpeakWord(word);
        setReadyWordKey(currentWordKey);
        if (updated) onCardUpdated?.(updated);
      })
      .finally(() => {
        if (!ac.signal.aborted) setPreparing(false);
      });

    return () => ac.abort();
  }, [open, currentCard, currentWordKey, onCardUpdated]);

  const lemma = currentCard ? cardLemma(currentCard) || currentCard.word : "";
  const headingMeta = currentCard
    ? flashcardHeadingParenthetical(
        currentCard.partOfSpeech ?? "",
        resolveFlashcardIpa(currentCard),
      )
    : "";
  const definition = speakWord?.definition?.trim() ?? "";
  const examplePlain = currentCard
    ? plainTextForSpeech(currentCard.example).trim()
    : "";

  const tutorPreamble = useMemo(() => {
    if (!speakWord) return "";
    return buildVocabAiTutorPreamble(speakWord, progress, "slow");
  }, [speakWord, progress]);

  const vocabSessionKickoff = useMemo(() => {
    if (!speakWord) return "";
    return buildVocabAiSessionKickoff(speakWord, progress);
  }, [speakWord, progress]);

  const vocabWordHandoff = useMemo(() => {
    if (!speakWord) return "";
    return buildVocabAiWordHandoff(speakWord, progress);
  }, [speakWord, progress]);

  const getApiKey = useCallback(async () => {
    const res = await fetch("/api/realtime-client-secret");
    const data = (await res.json()) as { apiKey?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? "Failed to get session");
    }
    if (!data.apiKey?.trim()) {
      throw new Error("Failed to get session");
    }
    return { apiKey: data.apiKey };
  }, []);

  const tryCountDailyWord = useCallback(async () => {
    if (dailyCountedWordKeysRef.current.has(currentWordKey)) return false;
    dailyCountedWordKeysRef.current.add(currentWordKey);

    if (!canIncrementVocabAiDaily(vocabAiCount)) {
      setWordCountedForDaily(true);
      return false;
    }

    const result = await incrementVocabAiCounter();
    setWordCountedForDaily(true);
    return result != null;
  }, [currentWordKey, vocabAiCount]);

  const handleAiMarkWordDone = useCallback(() => {
    void tryCountDailyWord().then((counted) => {
      if (counted) {
        toast.success(t("vocabAiTutorCountedByAi"));
      }
    });
  }, [tryCountDailyWord, t]);

  const advanceToNextWord = useCallback(() => {
    if (wordIndex + 1 >= sessionCards.length) {
      onClose();
      return;
    }
    setWordIndex((i) => i + 1);
    setWordCountedForDaily(false);
  }, [wordIndex, sessionCards.length, onClose]);

  const handleWordDone = useCallback(() => {
    void tryCountDailyWord();
    advanceToNextWord();
  }, [tryCountDailyWord, advanceToNextWord]);

  if (!open) return null;

  const empty = sessionCards.length === 0;
  const enrichingNextWord =
    preparing && readyWordKey != null && readyWordKey !== currentWordKey;
  const showRealtime = realtimeMounted && speakWord != null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vocab-ai-tutor-title"
    >
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/40 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div className="relative flex max-h-[min(88vh,480px)] w-full max-w-sm flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-950">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-100 px-4 py-2.5 dark:border-zinc-800">
          <div className="min-w-0">
            <h2
              id="vocab-ai-tutor-title"
              className="text-[13px] font-medium text-zinc-900 dark:text-zinc-50"
            >
              {t("vocabAiTutorModalTitle")}
            </h2>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {t("vocabAiTutorDailyProgress")
                .replace("{current}", String(Math.min(vocabAiCount, VOCAB_AI_DAILY_TARGET)))
                .replace("{total}", String(VOCAB_AI_DAILY_TARGET))}
              {dailyGoalDone ? ` · ${t("vocabAiTutorDailyGoalDoneHint")}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
            aria-label="Close"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </header>

        {empty ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
              {t("vocabAiTutorEmpty")}
            </p>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
              <p className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {lemma}
              </p>
              {headingMeta ? (
                <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                  {headingMeta}
                </p>
              ) : null}
              {definition ? (
                <p className="mt-2 text-[13px] leading-snug text-zinc-600 dark:text-zinc-300">
                  {definition}
                </p>
              ) : null}
              {examplePlain ? (
                <p className="mt-1.5 text-[11px] italic text-zinc-500 dark:text-zinc-400">
                  {examplePlain}
                </p>
              ) : null}

              <div className="mt-3">
                {preparing && !showRealtime ? (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t("vocabAiTutorEnriching")}
                  </p>
                ) : null}
                {enrichingNextWord ? (
                  <p className="mb-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {t("vocabAiTutorEnriching")}
                  </p>
                ) : null}
                {showRealtime ? (
                  <div
                    className={
                      enrichingNextWord
                        ? "pointer-events-none opacity-40"
                        : undefined
                    }
                  >
                    <CallKenPage
                      getApiKey={getApiKey}
                      layout="embedded"
                      embeddedVariant="vocab"
                      instructionPreambleOverride={tutorPreamble}
                      vocabWordKey={readyWordKey}
                      vocabSessionKickoffText={vocabSessionKickoff}
                      vocabWordHandoffText={vocabWordHandoff}
                      onVocabWordMarkedDone={handleAiMarkWordDone}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            <footer className="shrink-0 border-t border-zinc-100 px-4 py-2 dark:border-zinc-800">
              {wordCountedForDaily ? (
                <p className="mb-1.5 text-center text-[10px] text-emerald-700 dark:text-emerald-400/90">
                  {dailyGoalDone
                    ? t("vocabAiTutorPracticedNoMoreDaily")
                    : t("vocabAiTutorDailyCountedHint")}
                </p>
              ) : null}
              {multiWord ? (
                <button
                  type="button"
                  onClick={handleWordDone}
                  className="flex w-full items-center justify-center gap-0.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                >
                  {wordIndex + 1 >= sessionCards.length
                    ? t("vocabAiTutorFinish")
                    : t("vocabAiTutorNextWord")}
                  <ChevronRight className="h-3.5 w-3.5 opacity-60" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="flex w-full items-center justify-center text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400"
                >
                  {t("ariaClose")}
                </button>
              )}
            </footer>
          </>
        )}
      </div>
    </div>
  );
}
