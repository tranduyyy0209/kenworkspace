"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, Loader2, Play } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardDailyReview } from "@/components/flashcards/FlashcardDailyReview";
import { getAllFlashcards, type FlashcardWithSetName } from "@/lib/flashcard-storage";
import {
  buildPracticeSession,
  filterPracticeCards,
  PRACTICE_FILTERS,
  practiceFilterHint,
  type PracticeFilterId,
} from "@/lib/flashcard-practice-session";
import { fillTemplate } from "@/lib/fill-template";

export function FlashcardPracticeHub() {
  const { t, locale } = useI18n();
  const [allCards, setAllCards] = useState<FlashcardWithSetName[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<PracticeFilterId>("all");
  const [sessionCards, setSessionCards] = useState<FlashcardWithSetName[] | null>(
    null,
  );
  const [sessionKey, setSessionKey] = useState(0);

  const reload = useCallback(() => {
    setLoading(true);
    void getAllFlashcards()
      .then(setAllCards)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const filteredCount = useMemo(
    () => filterPracticeCards(allCards, filter).length,
    [allCards, filter],
  );

  const activeCount = useMemo(
    () => allCards.filter((c) => c.isActive).length,
    [allCards],
  );

  const hint = practiceFilterHint(
    filter,
    filteredCount,
    buildPracticeSession(allCards, filter).length,
  );

  function startSession() {
    const session = buildPracticeSession(allCards, filter);
    if (session.length === 0) return;
    setSessionCards(session);
    setSessionKey((k) => k + 1);
  }

  function endSession() {
    setSessionCards(null);
    reload();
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
          hideLauncher
          autoStart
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
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
          {t("flashcardPracticeFilterLabel")}
        </p>
        <div className="flex flex-wrap gap-2">
          {PRACTICE_FILTERS.map((f) => {
            const label = locale === "vi" ? f.labelVi : f.labelEn;
            const count = filterPracticeCards(allCards, f.id).length;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium transition-colors ${
                  filter === f.id
                    ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {label}
                {count > 0 ? (
                  <span className="ml-1 opacity-70">({count})</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
      </div>

      <button
        type="button"
        disabled={filteredCount === 0}
        onClick={startSession}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 py-3.5 text-base font-semibold text-white hover:bg-zinc-700 disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 sm:w-auto sm:px-8"
      >
        <Play className="h-5 w-5" />
        {t("flashcardPracticeStart")}
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
