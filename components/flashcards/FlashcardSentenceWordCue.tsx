"use client";

import { useI18n } from "@/components/i18n-provider";
import { VocabYoutubeButton } from "@/components/vocab/VocabYoutubeButton";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import { cardLemma } from "@/lib/flashcard-quiz";
import {
  flashcardHeading,
  flashcardWordWithoutGloss,
  formatFlashcardIpa,
  resolveFlashcardIpa,
} from "@/lib/flashcard-display";
import type { Flashcard } from "@/lib/flashcard-storage";
import { plainTextFromMaybeHtml } from "@/lib/vocab-gate-challenge";

type Props = {
  word: string;
  partOfSpeech?: string | null;
  ipa?: string | null;
  definition?: string;
  example?: string;
  /** Full card — uses lemma, IPA, definition, example when overrides omitted. */
  card?: Pick<
    Flashcard,
    "word" | "partOfSpeech" | "ipa" | "definition" | "example" | "senseSnapshot"
  >;
  embedded?: boolean;
  className?: string;
};

export function FlashcardSentenceWordCue({
  word,
  partOfSpeech,
  ipa,
  definition,
  example,
  card,
  embedded = false,
  className = "",
}: Props) {
  const { t } = useI18n();

  const rawWord = card?.word ?? word;
  const raw = flashcardWordWithoutGloss(rawWord);
  const pos = card?.partOfSpeech ?? partOfSpeech ?? undefined;
  const { lemma, posLabel } = flashcardHeading(raw, pos);
  const displayLemma = lemma.trim() || raw.trim() || rawWord.trim();
  const ipaLabel = formatFlashcardIpa(
    ipa ?? (card ? resolveFlashcardIpa(card) : undefined),
  );
  const pronounceWord = card
    ? cardLemma(card as Flashcard)
    : displayLemma;
  const definitionText = plainTextFromMaybeHtml(
    definition ?? card?.definition ?? "",
  );
  const exampleText = plainTextFromMaybeHtml(example ?? card?.example ?? "");

  const labelClass =
    "text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500";
  const bodyClass =
    "mt-1 text-sm leading-relaxed text-zinc-700 dark:text-zinc-200";

  return (
    <div
      className={
        embedded
          ? `px-4 pt-4 pb-3 ${className}`.trim()
          : `mb-4 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 dark:border-zinc-700 dark:bg-zinc-800/40 ${className}`.trim()
      }
    >
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
          {displayLemma}
          {posLabel ? (
            <span className="ml-1.5 text-sm font-normal text-zinc-500 dark:text-zinc-400">
              ({posLabel})
            </span>
          ) : null}
          {ipaLabel ? (
            <span className="ml-1.5 text-sm font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
              {ipaLabel}
            </span>
          ) : null}
        </p>
        <div className="flex shrink-0 items-center gap-0.5">
          <WordPronounceButton
            text={pronounceWord || displayLemma}
            label={t("pronounceWord")}
            headwordOnly
            className="!h-8 !w-8 !rounded-lg !border-0 !bg-transparent shadow-none hover:!bg-white dark:hover:!bg-zinc-700/90"
          />
          <VocabYoutubeButton
            word={pronounceWord || displayLemma}
            size="sm"
            className="!h-8 !w-8 rounded-lg hover:!bg-white dark:hover:!bg-zinc-700/90"
          />
        </div>
      </div>
      {definitionText || exampleText ? (
        <div className="mt-3 space-y-3 border-t border-zinc-200/80 pt-3 dark:border-zinc-700/80">
          {definitionText ? (
            <div>
              <p className={labelClass}>{t("meaning")}</p>
              <p className={bodyClass}>{definitionText}</p>
            </div>
          ) : null}
          {exampleText ? (
            <div>
              <p className={labelClass}>{t("example")}</p>
              <p className={`${bodyClass} italic text-zinc-600 dark:text-zinc-300`}>
                {exampleText}
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
