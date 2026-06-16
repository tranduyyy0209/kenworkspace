"use client";

import { Volume2 } from "lucide-react";
import { useRef, useState } from "react";
import {
  headwordForSpeech,
  plainTextForSpeech,
  speakEnglish,
  speakEnglishHeadword,
  speechSynthesisSupported,
} from "@/lib/english-speech";
import { playOpenAiSpeech } from "@/lib/article-tts-client";
import { readTtsVoicePrefs } from "@/lib/tts-voice-preference";

type Props = {
  text: string;
  /** Accessible label (e.g. “Listen to word”). */
  label: string;
  /** When true, speak lemma only (omit trailing `(v.)`, etc.). */
  headwordOnly?: boolean;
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
  headwordOnly = false,
  className = "",
  size = "sm",
}: Props) {
  const [busy, setBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  if (!speechSynthesisSupported()) return null;
  const spoken = headwordOnly ? headwordForSpeech(text) : plainTextForSpeech(text);
  if (!spoken) return null;

  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        abortRef.current?.abort();
        window.speechSynthesis?.cancel();

        void (async () => {
          setBusy(true);
          const ac = new AbortController();
          abortRef.current = ac;
          try {
            const engine = readTtsVoicePrefs().engine;
            const useBrowser =
              engine === "browser" ||
              (engine === "auto" && speechSynthesisSupported());

            if (useBrowser) {
              if (headwordOnly) speakEnglishHeadword(text);
              else speakEnglish(text);
              return;
            }

            if (engine === "openai") {
              const ok = await playOpenAiSpeech(spoken, ac.signal);
              if (ok) return;
            }

            if (headwordOnly) speakEnglishHeadword(text);
            else speakEnglish(text);
          } finally {
            if (!ac.signal.aborted) setBusy(false);
          }
        })();
      }}
      onMouseDown={(e) => e.preventDefault()}
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-zinc-100 ${sizeClass[size]} ${className}`}
    >
      <Volume2 aria-hidden />
    </button>
  );
}
