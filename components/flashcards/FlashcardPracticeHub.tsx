"use client";

import { useEffect, useState } from "react";
import { Loader2, Play, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardDailyReview } from "@/components/flashcards/FlashcardDailyReview";
import { getAllFlashcards, type FlashcardWithSetName } from "@/lib/flashcard-storage";
import {
  buildRandomPracticeSession,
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
      <div className="flex w-full items-center justify-center gap-2 rounded-2xl border border-zinc-200/80 bg-white py-16 text-sm text-zinc-500 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("flashcardPracticeLoading")}
      </div>
    );
  }

  if (allCards.length === 0) {
    return (
      <div className="w-full rounded-2xl border border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-14 text-center dark:border-zinc-700 dark:bg-zinc-900/50">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500">
          <Sparkles className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
          {t("flashcardPracticeEmptyTitle")}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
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
    <div className="w-full">
      <div className="flex w-full flex-col gap-4 rounded-2xl border border-zinc-200/90 bg-gradient-to-b from-white to-zinc-50/90 p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] sm:flex-row sm:items-center sm:justify-between sm:gap-6 dark:border-zinc-800 dark:from-zinc-900 dark:to-zinc-900/80 dark:shadow-none">
        <div className="flex min-w-0 flex-1 items-start gap-3.5">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600 ring-1 ring-rose-100/80 dark:bg-rose-950/40 dark:text-rose-400 dark:ring-rose-900/50"
            aria-hidden
          >
            <Sparkles className="h-5 w-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <h2 className="text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              {t("flashcardPracticeHubTitle")}
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
              {t("flashcardPracticeHubSubtitle")}
            </p>
            <p className="mt-2 text-xs text-zinc-400 dark:text-zinc-500">
              {fillTemplate(t("flashcardPracticeHubLibrary"), {
                n: String(allCards.length),
                round: String(PRACTICE_SESSION_WORD_COUNT),
              })}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={startSession}
          className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 sm:w-auto dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden />
          {t("flashcardPracticeStart")}
        </button>
      </div>
    </div>
  );
}
