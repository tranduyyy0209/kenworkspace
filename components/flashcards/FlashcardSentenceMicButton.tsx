"use client";

import { Loader2, Mic, Square } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";

type Props = {
  listening: boolean;
  transcribing?: boolean;
  disabled?: boolean;
  onToggle: () => void;
  className?: string;
};

export function FlashcardSentenceMicButton({
  listening,
  transcribing = false,
  disabled,
  onToggle,
  className = "",
}: Props) {
  const { t } = useI18n();
  const label = transcribing
    ? t("flashcardSentenceMicTranscribing")
    : listening
      ? t("flashcardSentenceMicStop")
      : t("flashcardSentenceMicStart");

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={listening}
      aria-busy={transcribing}
      aria-label={label}
      title={
        transcribing
          ? t("flashcardSentenceMicTranscribing")
          : listening
            ? t("flashcardSentenceMicListening")
            : label
      }
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition disabled:cursor-not-allowed disabled:opacity-40 ${
        listening
          ? "border-red-300 bg-red-600 text-white hover:bg-red-700 dark:border-red-800"
          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
      } ${className}`}
    >
      {transcribing ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      ) : listening ? (
        <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
      ) : (
        <Mic className="h-4 w-4 text-rose-500" strokeWidth={2} aria-hidden />
      )}
      <span className="sr-only">{label}</span>
    </button>
  );
}
