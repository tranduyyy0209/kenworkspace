"use client";

import { useI18n } from "@/components/i18n-provider";
import { WordPronounceButton } from "@/components/word-pronounce-button";
import {
  flashcardHeadingLine,
  flashcardWordWithoutGloss,
  parseFlashcardHeadingLine,
} from "@/lib/flashcard-display";
import type { PartOfSpeech } from "@/lib/types";

type Props = {
  word: string;
  ipa: string;
  /** DB value (`noun`) or omit when POS is only in `word`. */
  partOfSpeech?: string;
  posCode?: PartOfSpeech | null;
  onWordChange: (word: string) => void;
  onIpaChange: (ipa: string) => void;
  onPosCodeChange?: (pos: PartOfSpeech | null) => void;
  className?: string;
  id?: string;
};

export function FlashcardHeadwordField({
  word,
  ipa,
  partOfSpeech,
  posCode: _posCode,
  onWordChange,
  onIpaChange,
  onPosCodeChange,
  className = "",
  id,
}: Props) {
  const { t } = useI18n();
  const display = flashcardHeadingLine(
    flashcardWordWithoutGloss(word),
    partOfSpeech,
    ipa,
  );

  return (
    <div className={className}>
      <div className="flex gap-2">
        <input
          id={id}
          type="text"
          value={display}
          onChange={(e) => {
            const parsed = parseFlashcardHeadingLine(e.target.value);
            onWordChange(parsed.word);
            onIpaChange(parsed.ipa);
            if (onPosCodeChange) {
              onPosCodeChange(parsed.posCode);
            }
          }}
          placeholder={t("flashcardHeadwordPlaceholder")}
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-normal text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
        />
        <WordPronounceButton
          text={word || display}
          label={t("pronounceWord")}
          headwordOnly
        />
      </div>
    </div>
  );
}
