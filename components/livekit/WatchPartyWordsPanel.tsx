"use client";

import type { WatchPartySavedWord } from "@/lib/watch-party-words-storage";

type Props = {
  words: WatchPartySavedWord[];
  mediaTitle?: string;
};

export function WatchPartyWordsPanel({ words, mediaTitle }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {mediaTitle ? (
        <p className="shrink-0 truncate border-b border-zinc-100 px-3 py-2 text-[10px] text-zinc-400 dark:border-zinc-800">
          {mediaTitle}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {words.length === 0 ? (
          <p className="px-2 py-8 text-center text-xs text-zinc-500">
            Select words from subtitles and add to flashcards. They appear here for a quick review.
          </p>
        ) : (
          <ul className="space-y-2">
            {words.map((w) => (
              <li
                key={`${w.word}-${w.savedAt}`}
                className="rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800"
              >
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  {w.word}
                </p>
                {w.example ? (
                  <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {w.example}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
