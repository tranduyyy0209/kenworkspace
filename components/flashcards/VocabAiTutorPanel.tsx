"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronRight, X } from "lucide-react";
import type { Flashcard } from "@/lib/flashcard-storage";
import { useI18n } from "@/components/i18n-provider";
import {
  buildVocabAiTutorPreamble,
  flashcardToVocabAiWord,
  type VocabAiTutorWord,
} from "@/lib/vocab-ai-tutor-context";
import {
  pickVocabAiSessionCards,
  VOCAB_AI_SESSION_SIZE,
} from "@/lib/vocab-ai-tutor-queue";
import { incrementVocabAiCounter } from "@/components/daily-tasks/daily-tasks-auto-detect";

const CallKenPage = dynamic(
  () =>
    import("@/features/call-ken/routes/index").then((m) => m.CallKenPage),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center p-6 text-sm text-zinc-500 dark:text-zinc-400">
        Loading tutor…
      </div>
    ),
  },
);

export function VocabAiTutorPanel({
  open,
  onClose,
  allCards,
}: {
  open: boolean;
  onClose: () => void;
  allCards: Flashcard[];
}) {
  const { t } = useI18n();
  const sessionCards = useMemo(
    () => pickVocabAiSessionCards(allCards),
    [allCards],
  );
  const [wordIndex, setWordIndex] = useState(0);
  const [callKey, setCallKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    setWordIndex(0);
    setCallKey(0);
  }, [open, sessionCards]);

  const currentCard = sessionCards[wordIndex] ?? null;
  const currentWord: VocabAiTutorWord | null = currentCard
    ? flashcardToVocabAiWord(currentCard)
    : null;

  const tutorPreamble = useMemo(() => {
    if (!currentWord) return "";
    return buildVocabAiTutorPreamble(currentWord, {
      index: wordIndex,
      total: sessionCards.length,
    });
  }, [currentWord, wordIndex, sessionCards.length]);

  const getApiKey = useCallback(async () => {
    const res = await fetch("/api/realtime-client-secret");
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Failed to get session");
    return { apiKey: data.apiKey };
  }, []);

  const handleWordDone = useCallback(() => {
    incrementVocabAiCounter();
    if (wordIndex + 1 >= sessionCards.length) {
      onClose();
      return;
    }
    setWordIndex((i) => i + 1);
    setCallKey((k) => k + 1);
  }, [wordIndex, sessionCards.length, onClose]);

  if (!open) return null;

  const empty = sessionCards.length === 0;

  return (
    <>
      <button
        type="button"
        aria-label="Close vocab tutor"
        className="fixed inset-0 z-[84] bg-black/30 md:hidden"
        onClick={onClose}
      />
      <aside
        className="fixed bottom-0 right-0 z-[90] flex max-h-[min(92vh,900px)] w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-200 border-b-0 bg-zinc-50 shadow-[0_-12px_40px_rgba(15,23,42,0.15)] dark:border-zinc-700 dark:bg-zinc-950 md:top-0 md:h-full md:max-h-none md:w-[440px] md:rounded-none md:rounded-l-2xl md:border-b md:border-l md:border-t md:shadow-2xl"
        aria-label="Vocabulary AI tutor"
      >
        <div className="flex shrink-0 flex-col gap-2 border-b border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900 md:px-4">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {t("vocabAiTutorTitle")}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 rounded-lg p-2 text-zinc-500 transition hover:bg-zinc-100 dark:hover:bg-zinc-800"
              aria-label="Close"
            >
              <X className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>
          {!empty ? (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("vocabAiTutorProgress")
                .replace("{current}", String(wordIndex + 1))
                .replace("{total}", String(sessionCards.length))}
            </p>
          ) : null}
        </div>

        {empty ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {t("vocabAiTutorEmpty")}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
            >
              {t("ariaClose")}
            </button>
          </div>
        ) : (
          <>
            <div className="shrink-0 border-b border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950">
              <p className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
                {currentWord?.lemma}
              </p>
              {currentWord?.partOfSpeech ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {currentWord.partOfSpeech}
                </p>
              ) : null}
              {currentWord?.definition ? (
                <p className="mt-2 line-clamp-3 text-sm text-zinc-600 dark:text-zinc-300">
                  {currentWord.definition}
                </p>
              ) : null}
              <button
                type="button"
                onClick={handleWordDone}
                className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-600"
              >
                {wordIndex + 1 >= sessionCards.length
                  ? t("vocabAiTutorFinish")
                  : t("vocabAiTutorNextWord")}
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
              <CallKenPage
                key={callKey}
                getApiKey={getApiKey}
                layout="embedded"
                instructionPreambleOverride={tutorPreamble}
                embeddedTitle={t("vocabAiTutorCallTitle")}
              />
            </div>
          </>
        )}
      </aside>
    </>
  );
}

export { VOCAB_AI_SESSION_SIZE };
