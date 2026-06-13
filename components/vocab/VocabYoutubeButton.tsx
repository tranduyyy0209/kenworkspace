"use client";

import { useState } from "react";
import { Youtube } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { VocabYoutubeExamplesModal } from "@/components/vocab/VocabYoutubeExamplesModal";

type Props = {
  word: string;
  /** Minimum word length to show the button (default 2). */
  minLength?: number;
  className?: string;
  size?: "sm" | "md";
};

const SIZE_CLASS = {
  sm: "h-3.5 w-3.5",
  md: "h-4 w-4",
} as const;

export function VocabYoutubeButton({
  word,
  minLength = 2,
  className = "",
  size = "md",
}: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const trimmed = word.trim();

  if (trimmed.length < minLength) return null;

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          e.preventDefault();
          setOpen(true);
        }}
        onMouseDown={(e) => e.stopPropagation()}
        title={t("vocabYoutubeButtonTitle")}
        aria-label={t("vocabYoutubeButtonTitle")}
        className={`inline-flex shrink-0 items-center justify-center rounded-md text-red-600 transition hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:text-red-300 ${className}`}
      >
        <Youtube className={SIZE_CLASS[size]} aria-hidden />
      </button>
      <VocabYoutubeExamplesModal
        word={trimmed}
        open={open}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
