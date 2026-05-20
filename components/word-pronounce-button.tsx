"use client";

import { Volume2 } from "lucide-react";
import {
  plainTextForSpeech,
  speakEnglish,
  speechSynthesisSupported,
} from "@/lib/english-speech";

type Props = {
  text: string;
  /** Accessible label (e.g. “Listen to word”). */
  label: string;
  className?: string;
  size?: "sm" | "md";
};

const sizeClass = {
  sm: "h-7 w-7 [&_svg]:h-3.5 [&_svg]:w-3.5",
  md: "h-8 w-8 [&_svg]:h-4 [&_svg]:w-4",
} as const;

export function WordPronounceButton({
  text,
  label,
  className = "",
  size = "sm",
}: Props) {
  if (!speechSynthesisSupported()) return null;
  if (!plainTextForSpeech(text)) return null;

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        speakEnglish(text);
      }}
      onMouseDown={(e) => e.preventDefault()}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 ${sizeClass[size]} ${className}`}
    >
      <Volume2 aria-hidden />
    </button>
  );
}
