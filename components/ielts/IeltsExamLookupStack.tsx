"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { HighlightToolbar } from "@/components/ielts/HighlightToolbar";
import { LookupPanelHeader } from "@/components/lookup/lookup-panel-header";
import { shouldDismissSelectionLookup } from "@/components/lookup/selection-lookup-floating";
import { SelectionLookupStackShell } from "@/components/lookup/selection-lookup-stack-shell";
import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { useSelectionLookupPanel } from "@/components/lookup/use-selection-lookup-panel";
import type { SelectionAnchor } from "@/lib/selection-anchor";

export type IeltsExamToolbarState = {
  anchor: SelectionAnchor;
  selectedText: string;
  selectedTextWords?: string;
  sentenceContext?: string | null;
  hasHighlightId: boolean;
};

type Props = {
  toolbar: IeltsExamToolbarState;
  dismissRootRef: RefObject<HTMLElement | null>;
  showHighlightButtons: boolean;
  onHighlight: () => void;
  onUnhighlight: () => void;
  onFlashcard: (word: string) => void;
  onClose: () => void;
  zIndex?: number;
};

export function IeltsExamLookupStack({
  toolbar,
  dismissRootRef,
  showHighlightButtons,
  onHighlight,
  onUnhighlight,
  onFlashcard,
  onClose,
  zIndex = 49,
}: Props) {
  const stackRef = useRef<HTMLDivElement>(null);
  const selection = {
    text: toolbar.selectedText,
    sentenceContext: toolbar.sentenceContext,
  };
  const {
    lookupOpen,
    defineLoading,
    defineError,
    defineResult,
    defineExpanded,
    setDefineExpanded,
    translateLoading,
    translateError,
    translateResult,
    runDefine,
    runTranslate,
    resetLookup,
  } = useSelectionLookupPanel(selection);

  const lookupPositionKey = `${toolbar.selectedText}:${toolbar.anchor.x}:${toolbar.anchor.top}:${toolbar.anchor.bottom}`;

  const closeAll = useCallback(() => {
    resetLookup();
    // Clear highlight so exam mouseup handlers do not reopen the stack.
    window.getSelection()?.removeAllRanges();
    onClose();
  }, [onClose, resetLookup]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (
        !shouldDismissSelectionLookup(
          e.target,
          stackRef.current,
          dismissRootRef.current,
        )
      ) {
        return;
      }
      closeAll();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeAll();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [closeAll, dismissRootRef]);

  const flashcardText = toolbar.selectedTextWords ?? toolbar.selectedText;

  return (
    <SelectionLookupStackShell
      stackRef={stackRef}
      anchor={toolbar.anchor}
      positionKey={lookupPositionKey}
      zIndex={zIndex}
      remeasureDeps={[
        lookupOpen,
        defineResult,
        translateResult,
        translateLoading,
        defineLoading,
      ]}
    >
      <HighlightToolbar
        embedded
        x={0}
        y={0}
        hasHighlightId={toolbar.hasHighlightId}
        selectedText={toolbar.selectedText}
        flashcardText={flashcardText}
        onHighlight={onHighlight}
        onUnhighlight={onUnhighlight}
        onSearch={(t) => void runDefine(t)}
        onTranslate={(t) => void runTranslate(t, toolbar.sentenceContext)}
        onFlashcard={(w) => {
          onFlashcard(w);
          closeAll();
        }}
        showHighlightButtons={showHighlightButtons}
      />
      <div
        data-lookup-ui="panel"
        className="flex w-[min(92vw,460px)] max-h-[min(70vh,480px)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <LookupPanelHeader
          word={toolbar.selectedText}
          ipa={
            lookupOpen === "define"
              ? defineResult?.senses?.[0]?.ipaUs
              : translateResult?.ipaUs
          }
          partOfSpeech={
            lookupOpen === "define"
              ? defineResult?.senses?.[0]?.partOfSpeech
              : translateResult?.senses?.[0]?.partOfSpeech
          }
          meaning={
            lookupOpen === "define"
              ? defineResult?.senses?.[0]?.meaning
              : translateResult?.translation
          }
          loading={lookupOpen === "define" ? defineLoading : translateLoading}
          onClose={closeAll}
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
          {lookupOpen === "define" ? (
            defineLoading ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Loading…</p>
            ) : defineError ? (
              <p className="mt-2 text-xs text-red-600 dark:text-red-300">{defineError}</p>
            ) : defineResult?.senses?.length ? (
              <div className="mt-2 space-y-2">
                {defineResult.senses
                  .slice(0, defineExpanded ? 6 : 3)
                  .map((s, idx) => (
                    <div
                      key={`${s.partOfSpeech}-${idx}`}
                      className="rounded-xl bg-zinc-50 px-3 py-2 text-xs text-zinc-800 dark:bg-zinc-800/60 dark:text-zinc-100"
                    >
                      <p className="font-semibold">
                        <span className="mr-1.5 inline-flex items-center rounded-full bg-zinc-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white dark:bg-zinc-100 dark:text-zinc-900">
                          {s.partOfSpeech.toUpperCase()}
                        </span>
                        <span className="opacity-80">{s.level}</span>
                        <span className="ml-1.5 font-normal opacity-70">{s.ipaUs}</span>
                      </p>
                      <p className="mt-1 font-medium">{s.meaning}</p>
                      {s.examples?.[0] ? (
                        <p className="mt-1 text-zinc-600 dark:text-zinc-300">
                          “{s.examples[0]}”
                        </p>
                      ) : null}
                    </div>
                  ))}
                {defineResult.senses.length > 3 ? (
                  <button
                    type="button"
                    className="w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setDefineExpanded((v) => !v)}
                  >
                    {defineExpanded
                      ? "Show less"
                      : `Show more (${defineResult.senses.length})`}
                  </button>
                ) : null}
              </div>
            ) : null
          ) : null}
          {lookupOpen === "translate" ? (
            translateLoading ? (
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Translating…</p>
            ) : translateError ? (
              <p className="mt-2 text-xs text-red-600 dark:text-red-300">{translateError}</p>
            ) : translateResult ? (
              <TranslationDetailContent result={translateResult} omitPrimary />
            ) : null
          ) : null}
        </div>
      </div>
    </SelectionLookupStackShell>
  );
}
