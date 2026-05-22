"use client";

import type { ReactNode } from "react";
import type { DictionaryEntry } from "@/lib/types";
import type { TranslationKey } from "@/lib/i18n";
import { DictionarySenseBlock } from "@/components/dictionary/DictionarySenseBlock";
import { WordPronounceButton } from "@/components/word-pronounce-button";

export function DictionaryEntryPanel({
  entry,
  t,
  posLabel,
  selectedSenseIndex,
  onSelectSense,
  selectableSenses,
  compact,
  dense,
  headerActions,
}: {
  entry: DictionaryEntry;
  t: (k: TranslationKey) => string;
  posLabel: (pos: string) => string;
  selectedSenseIndex?: number;
  onSelectSense?: (index: number) => void;
  selectableSenses?: boolean;
  compact?: boolean;
  dense?: boolean;
  headerActions?: ReactNode;
}) {
  const tight = dense || compact;
  const primary = entry.senses[0];
  const selected =
    typeof selectedSenseIndex === "number"
      ? entry.senses[
          Math.min(Math.max(0, selectedSenseIndex), entry.senses.length - 1)
        ]
      : primary;

  const tagClass = dense
    ? "rounded-md bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
    : "rounded-full bg-zinc-900 px-2.5 py-0.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900";
  const tagOutlineClass = dense
    ? "rounded-md border border-zinc-200/90 bg-zinc-50/80 px-2 py-0.5 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-300"
    : "rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-0.5 font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200";

  return (
    <div className={dense ? "space-y-3" : "space-y-4"}>
      <div>
        <h3
          className={`font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 ${
            dense ? "text-lg" : compact ? "text-xl" : "text-2xl"
          }`}
        >
          {entry.word}
        </h3>
        {selected && (
          <div
            className={`mt-1 flex flex-wrap items-center gap-1.5 ${
              dense ? "text-[11px]" : "text-sm"
            }`}
          >
            <span className={tagClass}>{selected.level}</span>
            <span className={tagOutlineClass}>
              {posLabel(selected.partOfSpeech)}
            </span>
            {selected.ipaUs ? (
              <span className={tagOutlineClass}>
                IPA (US): {selected.ipaUs}
              </span>
            ) : null}
          </div>
        )}
        {entry.wordFamily && entry.wordFamily.length > 0 && (
          <p
            className={`mt-1.5 text-zinc-600 dark:text-zinc-400 ${
              dense ? "text-xs" : "text-sm"
            }`}
          >
            <span className="font-medium text-zinc-700 dark:text-zinc-300">
              {t("wordFamily")}
            </span>{" "}
            {entry.wordFamily.join(" • ")}
          </p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <WordPronounceButton
            text={entry.word}
            label={t("pronounceWord")}
            headwordOnly
            size={dense || compact ? "sm" : "md"}
          />
          {headerActions}
        </div>
      </div>

      {selectableSenses && entry.senses.length > 1 && (
        <p
          className={
            dense
              ? "text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              : "text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400"
          }
        >
          {t("flashcardSelectSense")}
        </p>
      )}

      <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {entry.senses.map((sense, idx) => {
          const isSelected =
            typeof selectedSenseIndex === "number"
              ? idx === selectedSenseIndex
              : idx === 0;
          const selectable = selectableSenses && entry.senses.length > 1;
          const inner = (
            <DictionarySenseBlock
              sense={sense}
              hideTags={idx === 0 && !selectable}
              t={t}
              posLabel={posLabel}
              compact={compact && !dense}
              dense={dense}
            />
          );
          if (!selectable) {
            return (
              <div key={`${sense.partOfSpeech}-${idx}`}>
                {idx > 0 && !compact ? (
                  <div className="my-4 h-px bg-zinc-200 dark:bg-zinc-800" />
                ) : null}
                {inner}
              </div>
            );
          }
          return (
            <button
              key={`${sense.partOfSpeech}-${idx}`}
              type="button"
              onClick={() => onSelectSense?.(idx)}
              className={`block w-full rounded-xl px-2 text-left transition ${
                isSelected
                  ? "ring-2 ring-red-500/80 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
              }`}
            >
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}
