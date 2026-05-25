"use client";

import { useI18n } from "@/components/i18n-provider";
import { DictionarySenseBlock } from "@/components/dictionary/DictionarySenseBlock";
import { DictionaryInlineChips } from "@/components/dictionary/DictionaryInlineChips";
import { dictionaryPosLabel } from "@/lib/dictionary-pos-labels";
import {
  getSelectedSense,
  type FlashcardSenseSnapshot,
} from "@/lib/flashcard-sense-snapshot";
import {
  dictionaryExamplesForDisplay,
  isDistinctUserExample,
} from "@/lib/flashcard-examples";
import { sanitizeFlashcardDefinitionHtml } from "@/lib/sanitize-html-app";

export function FlashcardSenseDetail({
  snapshot,
  definitionFallback,
  exampleHtml,
}: {
  snapshot?: FlashcardSenseSnapshot | null;
  definitionFallback?: string;
  exampleHtml?: string;
}) {
  const { t } = useI18n();
  const posLabel = (pos: string) => dictionaryPosLabel(pos, t);
  const sense = snapshot ? getSelectedSense(snapshot) : null;
  const dictExamples = sense
    ? dictionaryExamplesForDisplay(sense.examples)
    : [];
  const showUserExample =
    !!exampleHtml &&
    isDistinctUserExample(exampleHtml, dictExamples);

  if (!sense) {
    return (
      <div className="space-y-1.5">
        {definitionFallback ? (
          <div
            className="prose prose-sm max-w-none text-zinc-600 prose-p:my-1 dark:prose-invert dark:text-zinc-400"
            dangerouslySetInnerHTML={{
              __html: sanitizeFlashcardDefinitionHtml(definitionFallback),
            }}
          />
        ) : (
          <p className="text-sm text-zinc-400">—</p>
        )}
        {exampleHtml ? (
          <div
            className="prose prose-sm max-w-none italic text-zinc-500 prose-zinc dark:prose-invert dark:text-zinc-400"
            dangerouslySetInnerHTML={{
              __html: sanitizeFlashcardDefinitionHtml(exampleHtml),
            }}
          />
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-2 text-[13px]">
      {snapshot?.wordFamily && snapshot.wordFamily.length > 0 && (
        <div>
          <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {t("wordFamily")}
          </p>
          <div className="mt-0.5">
            <DictionaryInlineChips
              items={snapshot.wordFamily}
              naLabel={t("na")}
              dense
            />
          </div>
        </div>
      )}
      <DictionarySenseBlock
        sense={sense}
        hideTags
        hideEmptySections
        t={t}
        posLabel={posLabel}
        dense
      />
      {showUserExample ? (
        <div>
          <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {t("flashcardFromReading")}
          </p>
          <div
            className="prose prose-sm mt-0.5 max-w-none text-xs leading-relaxed text-zinc-600 prose-p:my-0.5 prose-p:text-xs prose-p:leading-relaxed dark:prose-invert dark:text-zinc-400"
            dangerouslySetInnerHTML={{
              __html: sanitizeFlashcardDefinitionHtml(exampleHtml),
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
