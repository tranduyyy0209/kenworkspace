"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { FlashcardPracticeWriteStep } from "@/components/flashcards/FlashcardPracticeWriteStep";
import { FlashcardSentenceWordCue } from "@/components/flashcards/FlashcardSentenceWordCue";
import type { VocabItem } from "@/lib/ielts-speaking-storage";

type Props = {
  open: boolean;
  item: VocabItem | null;
  onClose: () => void;
};

export function SpeakingTopicVocabPracticeModal({
  open,
  item,
  onClose,
}: Props) {
  const { t } = useI18n();

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || !item) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
      role="dialog"
      aria-modal
      aria-labelledby="topic-vocab-practice-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-black/40"
        aria-label={t("close")}
        onClick={onClose}
      />
      <div className="relative z-10 flex max-h-[min(90vh,40rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
          <h2
            id="topic-vocab-practice-title"
            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {t("speakingTopicVocabPracticeTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            aria-label={t("close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-y-auto">
          <FlashcardSentenceWordCue
            embedded
            word={item.word}
            definition={item.explanation}
            example={item.example}
          />
          <div className="border-t border-zinc-200/80 px-4 py-3 dark:border-zinc-700/80">
            <FlashcardPracticeWriteStep
              key={item.word}
              practiceTarget={{
                word: item.word,
                definition: item.explanation,
                example: item.example,
              }}
              embeddedInGate
              hideWordCue
              onComplete={() => onClose()}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
