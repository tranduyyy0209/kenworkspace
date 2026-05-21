"use client";

import { useState } from "react";
import type { TranslationLookupResult } from "@/lib/types";
import {
  flashcardHeadingParenthetical,
  formatFlashcardIpa,
} from "@/lib/flashcard-display";

const POS_LABEL: Record<string, string> = {
  n: "noun",
  v: "verb",
  adj: "adjective",
  adv: "adverb",
  prep: "preposition",
  pron: "pronoun",
  conj: "conjunction",
  det: "determiner",
  interj: "interjection",
  phrase: "phrase",
  other: "other",
};

export function TranslationDetailContent({
    result,
    omitPrimary = false,
    compact = false,
}: {
    result: TranslationLookupResult;
    omitPrimary?: boolean;
    compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const senses = result.senses ?? [];
  const hasRich = senses.length > 0 || !!result.contextTranslation;
  const wrap = compact ? "mt-1 space-y-1.5" : "mt-2 space-y-2";
  const box = compact
    ? "rounded-lg px-2 py-1.5 text-[11px]"
    : "rounded-xl px-3 py-2 text-xs";
  const senseBox = compact
    ? "rounded-lg bg-zinc-50 px-2 py-1.5 text-[11px] text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100"
    : "rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100";

  if (!hasRich) {
    if (omitPrimary) return null;
    return (
      <div
        className={`${wrap} bg-sky-50 text-sky-950 dark:bg-sky-950/30 dark:text-sky-100 ${box}`}
      >
        <p className="whitespace-pre-wrap font-semibold">{result.translation}</p>
      </div>
    );
  }

  return (
    <div className={wrap}>
      {!omitPrimary ? (
        <div
          className={`${box} bg-sky-50 text-sky-950 dark:bg-sky-950/30 dark:text-sky-100`}
        >
          <p className={compact ? "font-semibold" : "text-sm font-semibold"}>
            {result.translation}
            {result.ipaUs ? (
              <span className="font-normal opacity-90">
                {" "}
                (
                {flashcardHeadingParenthetical("", result.ipaUs) ||
                  formatFlashcardIpa(result.ipaUs) ||
                  result.ipaUs}
                )
              </span>
            ) : null}
          </p>
          {result.register ? (
            <p className="mt-0.5 text-[10px] leading-snug opacity-90">{result.register}</p>
          ) : null}
        </div>
      ) : result.register ? (
        <p className="text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
          {result.register}
        </p>
      ) : null}

      {result.contextTranslation ? (
        <div className={`${box} bg-zinc-50 text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100`}>
          <p className="text-[9px] font-semibold uppercase tracking-wide text-zinc-500">
            In context
          </p>
          <p className="mt-0.5 leading-snug">{result.contextTranslation}</p>
        </div>
      ) : null}

      {senses.length > 0 ? (
        <>
          {senses.slice(0, expanded ? 6 : compact ? 2 : 3).map((s, idx) => (
            <div key={`${s.partOfSpeech}-${idx}`} className={senseBox}>
              <p className="font-semibold">
                <span className="mr-1 inline-flex rounded-full bg-sky-900 px-1.5 py-px font-mono text-[9px] font-bold text-white dark:bg-sky-200 dark:text-sky-950">
                  {(POS_LABEL[s.partOfSpeech] ?? s.partOfSpeech).toUpperCase()}
                </span>
              </p>
              <p className="mt-0.5 font-medium">{s.meaning}</p>
              {s.note ? (
                <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">{s.note}</p>
              ) : null}
              {s.examples?.[0] ? (
                <p className="mt-0.5 text-zinc-600 dark:text-zinc-300">“{s.examples[0]}”</p>
              ) : null}
            </div>
          ))}
          {senses.length > (compact ? 2 : 3) ? (
            <button
              type="button"
              className="w-full rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? "Show less" : `Show more (${senses.length})`}
            </button>
          ) : null}
        </>
      ) : null}

      {result.relatedWords && result.relatedWords.length > 0 ? (
        <p className="text-[10px] leading-snug text-zinc-600 dark:text-zinc-400">
          <span className="font-semibold text-zinc-700 dark:text-zinc-300">Related: </span>
          {result.relatedWords.join(" · ")}
        </p>
      ) : null}
    </div>
  );
}
