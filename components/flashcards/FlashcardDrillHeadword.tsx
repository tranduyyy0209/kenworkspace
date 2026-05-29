"use client";

import { flashcardDrillLemma, flashcardWordWithoutGloss } from "@/lib/flashcard-display";
import type { Flashcard } from "@/lib/flashcard-storage";

type Props = {
  card: Pick<Flashcard, "word" | "partOfSpeech">;
  className?: string;
};

/** Practice drills: lemma + short POS only (no IPA). */
export function FlashcardDrillHeadword({ card, className = "" }: Props) {
  const { lemma, posLabel } = flashcardDrillLemma(card.word, card.partOfSpeech);
  const displayLemma =
    lemma.trim() ||
    flashcardWordWithoutGloss(card.word).trim() ||
    card.word.trim();

  return (
    <p
      className={`text-[15px] font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-100 ${className}`.trim()}
    >
      {displayLemma}
      {posLabel ? (
        <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">
          {" "}
          ({posLabel})
        </span>
      ) : null}
    </p>
  );
}
