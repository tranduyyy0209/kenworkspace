"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Loader2, Play } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardDailyReview } from "@/components/flashcards/FlashcardDailyReview";
import { getAllFlashcards, type FlashcardWithSetName } from "@/lib/flashcard-storage";
import {
  buildRandomPracticeSession,
  getPracticeEligibleCards,
  practiceSessionHintKey,
  PRACTICE_SESSION_WORD_COUNT,
} from "@/lib/flashcard-practice-session";
import { fillTemplate } from "@/lib/fill-template";

export function FlashcardPracticeHub() {
  const { t } = useI18n();
  const [allCards, setAllCards] = useState<FlashcardWithSetName[]>([]);
  const [loading, setLoading] = useState(true);
  const [sessionCards, setSessionCards] = useState<FlashcardWithSetName[] | null>(
    null,
  );
  const [sessionKey, setSessionKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void getAllFlashcards()
      .then((cards) => {
        if (!cancelled) setAllCards(cards);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const eligibleCards = getPracticeEligibleCards(allCards);
  const activeCount = allCards.filter((c) => c.isActive).length;
  const previewSessionSize = Math.min(
    PRACTICE_SESSION_WORD_COUNT,
    eligibleCards.length,
  );
  const hintKey = practiceSessionHintKey(
    eligibleCards.length,
    previewSessionSize,
  );

  function startSession() {
    const session = buildRandomPracticeSession(allCards);
    if (session.length === 0) return;
    setSessionCards(session);
    setSessionKey((k) => k + 1);
  }

  function endSession() {
    setSessionCards(null);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-zinc-500">
        <Loader2 className="h-5 w-5 animate-spin" />
        {t("flashcardPracticeLoading")}
      </div>
    );
  }

  if (allCards.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-900">
        <p className="text-base font-semibold text-zinc-700 dark:text-zinc-300">
          {t("flashcardPracticeEmptyTitle")}
        </p>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          {t("flashcardPracticeEmptyHint")}
        </p>
      </div>
    );
  }

  if (sessionCards && sessionCards.length > 0) {
    return (
      <div className="space-y-4">
        <FlashcardDailyReview
          key={sessionKey}
          cards={sessionCards}
          distractorPool={allCards}
          hideLauncher
          autoStart
          oneQuestionPerWord
          onSessionEnd={endSession}
        />
        <button
          type="button"
          onClick={endSession}
          className="text-sm text-zinc-500 underline-offset-2 hover:text-zinc-800 hover:underline dark:hover:text-zinc-300"
        >
          {t("flashcardPracticeBackToHub")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
          {t("flashcardPracticeHubTitle")}
        </h2>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          {t("flashcardPracticeHubSubtitle")}
        </p>
        <p className="mt-3 text-xs text-zinc-400 dark:text-zinc-500">
          {fillTemplate(t("flashcardPracticeHubStats"), {
            total: String(allCards.length),
            active: String(activeCount),
          })}
        </p>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {hintKey === "flashcardPracticeHintEmpty"
            ? t("flashcardPracticeHintEmpty")
            : fillTemplate(t(hintKey), {
                session: String(previewSessionSize),
                total: String(eligibleCards.length),
              })}
        </p>
      </div>

      <button
        type="button"
        onClick={startSession}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 py-3.5 text-base font-semibold text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 sm:w-auto sm:px-8"
      >
        <Play className="h-5 w-5" />
        {t("flashcardPracticeStart")}
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
