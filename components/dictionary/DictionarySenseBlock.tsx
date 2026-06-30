"use client";

import type { DictionarySense } from "@/lib/types";
import type { TranslationKey } from "@/lib/i18n";
import { DictionaryInlineChips } from "@/components/dictionary/DictionaryInlineChips";
import { dictionaryExamplesForDisplay } from "@/lib/flashcard-examples";
import { hasChipItems } from "@/lib/flashcard-chip-fields";

function sectionLabelClass(dense: boolean, compact: boolean): string {
  if (dense) {
    return "text-[11px] font-medium text-zinc-500 dark:text-zinc-400";
  }
  if (compact) {
    return "text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
  }
  return "text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
}

export function DictionarySenseBlock({
  sense,
  hideTags,
  t,
  posLabel,
  compact,
  dense,
  hideEmptySections,
}: {
  sense: DictionarySense;
  hideTags?: boolean;
  t: (k: TranslationKey) => string;
  posLabel: (pos: string) => string;
  /** Tighter spacing for add-vocab modal. */
  compact?: boolean;
  /** Flashcard list: smaller type, no shouty labels. */
  dense?: boolean;
  /** Omit collocation / phrasal / synonym / antonym / example blocks when empty. */
  hideEmptySections?: boolean;
}) {
  const tight = dense || compact;
  const space = dense
    ? "space-y-2 py-0"
    : compact
      ? "space-y-3 py-3"
      : "space-y-4 py-4";
  const labelClass = sectionLabelClass(!!dense, !!compact && !dense);
  const meaningClass = dense
    ? "mt-1 text-sm leading-snug text-zinc-700 dark:text-zinc-300"
    : compact
      ? "mt-1.5 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100"
      : "mt-2 text-lg leading-8 text-zinc-900 dark:text-zinc-100";
  const exampleListClass = dense
    ? "mt-1 space-y-1 rounded-lg border border-zinc-200/80 bg-zinc-50/60 p-2.5 text-zinc-800 dark:border-zinc-700/80 dark:bg-zinc-800/50 dark:text-zinc-200"
    : tight
      ? "mt-1.5 space-y-1.5 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-100"
      : "mt-2 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/70 p-5 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-100";
  const exampleItemClass = dense
    ? "text-xs leading-relaxed"
    : "text-sm leading-relaxed";
  const displayExamples = dense
    ? dictionaryExamplesForDisplay(sense.examples)
    : sense.examples.length > 0
      ? sense.examples.slice(0, 2)
      : [];
  const showCollocations =
    !hideEmptySections || hasChipItems(sense.collocations);
  const showPhrasal =
    !hideEmptySections || hasChipItems(sense.phrasalVerbs);
  const showSynonyms =
    !hideEmptySections || hasChipItems(sense.synonyms);
  const showAntonyms =
    !hideEmptySections || hasChipItems(sense.antonyms);
  const showParaphrases =
    !hideEmptySections || hasChipItems(sense.paraphrases);
  const showExamples =
    !hideEmptySections || displayExamples.length > 0;

  return (
    <div className={`${space} first:pt-0`}>
      {!hideTags && (
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-zinc-900 px-3 py-1 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            {sense.level}
          </span>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            {posLabel(sense.partOfSpeech)}
          </span>
          <span className="rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-sm font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            IPA (US): {sense.ipaUs}
          </span>
        </div>
      )}
      <div>
        <p className={labelClass}>{t("meaning")}</p>
        <p className={meaningClass}>{sense.meaning}</p>
      </div>
      {showCollocations ? (
        <div>
          <p className={labelClass}>{t("collocations")}</p>
          <div className={dense ? "mt-0.5" : "mt-1"}>
            <DictionaryInlineChips
              items={sense.collocations ?? []}
              naLabel={t("na")}
              dense={dense}
              hideWhenEmpty={hideEmptySections}
            />
          </div>
        </div>
      ) : null}
      {showPhrasal ? (
        <div>
          <p className={labelClass}>{t("phrasalVerbs")}</p>
          <div className={dense ? "mt-0.5" : "mt-1"}>
            <DictionaryInlineChips
              items={sense.phrasalVerbs ?? []}
              naLabel={t("na")}
              dense={dense}
              hideWhenEmpty={hideEmptySections}
            />
          </div>
        </div>
      ) : null}
      {showSynonyms ? (
        <div>
          <p className={labelClass}>{t("synonyms")}</p>
          <div className={dense ? "mt-0.5" : "mt-1"}>
            <DictionaryInlineChips
              items={sense.synonyms}
              naLabel={t("na")}
              dense={dense}
              hideWhenEmpty={hideEmptySections}
            />
          </div>
        </div>
      ) : null}
      {showAntonyms ? (
        <div>
          <p className={labelClass}>{t("antonyms")}</p>
          <div className={dense ? "mt-0.5" : "mt-1"}>
            <DictionaryInlineChips
              items={sense.antonyms}
              naLabel={t("na")}
              dense={dense}
              hideWhenEmpty={hideEmptySections}
            />
          </div>
        </div>
      ) : null}
      {showParaphrases ? (
        <div>
          <p className={labelClass}>{t("paraphrases")}</p>
          <div className={dense ? "mt-0.5" : "mt-1"}>
            <DictionaryInlineChips
              items={sense.paraphrases ?? []}
              naLabel={t("na")}
              dense={dense}
              hideWhenEmpty={hideEmptySections}
            />
          </div>
        </div>
      ) : null}
      {showExamples ? (
        <div>
          <p className={labelClass}>{t("example")}</p>
          <ul className={exampleListClass}>
            {displayExamples.map((example) => (
              <li key={example} className={exampleItemClass}>
                {example}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
