"use client";

import type { RefObject } from "react";
import { LookupPanelHeader } from "@/components/lookup/lookup-panel-header";
import { SelectionLookupStackShell } from "@/components/lookup/selection-lookup-stack-shell";
import { SelectionLookupToolbarWithShortcuts } from "@/components/lookup/selection-lookup-toolbar-with-shortcuts";
import { SelectionLookupDetailBody } from "@/components/lookup/selection-lookup-detail-body";
import type { TranslationLookupResult } from "@/lib/types";

type Props = {
  stackRef: RefObject<HTMLDivElement | null>;
  selection: {
    text: string;
    x: number;
    top: number;
    bottom: number;
  };
  positionKey: string;
  lookupDetailOpen: boolean;
  translateLoading: boolean;
  translateError: string | null;
  translateResult: TranslationLookupResult | null;
  onLookup: () => void;
  onAddFlashcard: () => void;
  onCloseLookup: () => void;
};

/** Selection toolbar + translate panel — loaded only after the user highlights text. */
export function ArticleReadSelectionLookup({
  stackRef,
  selection,
  positionKey,
  lookupDetailOpen,
  translateLoading,
  translateError,
  translateResult,
  onLookup,
  onAddFlashcard,
  onCloseLookup,
}: Props) {
  return (
    <SelectionLookupStackShell
      stackRef={stackRef}
      anchor={{
        x: selection.x,
        top: selection.top,
        bottom: selection.bottom,
      }}
      positionKey={positionKey}
      remeasureDeps={[lookupDetailOpen, translateResult, translateLoading]}
    >
      {!lookupDetailOpen ? (
        <SelectionLookupToolbarWithShortcuts
          word={selection.text}
          onLookup={onLookup}
          onAdd={onAddFlashcard}
        />
      ) : null}
      {lookupDetailOpen ? (
        <div className="flex max-h-[min(70vh,480px)] w-[min(92vw,420px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
          <LookupPanelHeader
            word={selection.text}
            ipa={translateResult?.ipaUs}
            partOfSpeech={translateResult?.senses?.[0]?.partOfSpeech}
            meaning={translateResult?.translation}
            loading={translateLoading && !translateResult}
            onClose={onCloseLookup}
          />
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
            <SelectionLookupDetailBody
              translateLoading={translateLoading}
              translateError={translateError}
              translateResult={translateResult}
            />
          </div>
        </div>
      ) : null}
    </SelectionLookupStackShell>
  );
}
