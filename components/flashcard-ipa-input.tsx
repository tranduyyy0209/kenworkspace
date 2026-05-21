"use client";

import { useI18n } from "@/components/i18n-provider";
import { flashcardIpaInputClassName } from "@/lib/flashcard-ipa";

type Props = {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  id?: string;
};

export function FlashcardIpaInput({
  value,
  onChange,
  className = "",
  id,
}: Props) {
  const { t } = useI18n();
  return (
    <input
      id={id}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={t("flashcardIpaPlaceholder")}
      aria-label={t("flashcardIpaLabel")}
      spellCheck={false}
      autoCorrect="off"
      autoCapitalize="off"
      className={`${flashcardIpaInputClassName} ${className}`.trim()}
    />
  );
}
