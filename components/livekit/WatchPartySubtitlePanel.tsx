"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { Loader2 } from "lucide-react";
import { AddFlashcardModal } from "@/components/ielts";
import { LookupPanelHeader } from "@/components/lookup/lookup-panel-header";
import { SelectionLookupFloating } from "@/components/lookup/selection-lookup-floating";
import { SelectionLookupToolbar } from "@/components/lookup/selection-lookup-toolbar";
import { TranslationDetailContent } from "@/components/lookup/translation-detail-content";
import { useSelectionLookupPanel } from "@/components/lookup/use-selection-lookup-panel";
import { getSelectionAnchor } from "@/lib/selection-anchor";
import {
  appendWatchPartyWord,
  exampleWithWatchTimestamp,
  formatWatchMediaTimestamp,
} from "@/lib/watch-party-words-storage";
import { findActiveCueIndex, type VttCue } from "@/lib/vtt-parse";

type Props = {
  cues: VttCue[];
  currentTime: number;
  mediaKey: string;
  hasSubtitleSource: boolean;
  visible?: boolean;
};

/** Keep the active cue near the vertical center of the scroll area (not pinned to the bottom). */
function scrollActiveLineToCenter(container: HTMLElement, row: HTMLElement) {
  const containerRect = container.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  const rowCenter = rowRect.top + rowRect.height / 2;
  const containerCenter = containerRect.top + containerRect.height / 2;
  const delta = rowCenter - containerCenter;
  if (Math.abs(delta) < 24) {
    return;
  }
  container.scrollTop += delta;
}

const SubtitleCueRow = memo(function SubtitleCueRow({
  cue,
  idx,
  active,
  rowRef,
}: {
  cue: VttCue;
  idx: number;
  active: boolean;
  rowRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      ref={active ? rowRef : undefined}
      data-cue-idx={idx}
      className={`flex cursor-text items-start gap-2 rounded-lg px-2 py-2 text-sm leading-relaxed transition-colors ${
        active
          ? "bg-red-50 text-red-900 ring-1 ring-red-200"
          : "text-zinc-700 hover:bg-zinc-50"
      }`}
    >
      <span className="shrink-0 tabular-nums text-[10px] font-medium text-zinc-400">
        {formatWatchMediaTimestamp(cue.start)}
      </span>
      <span className="min-w-0 flex-1 select-text">{cue.text}</span>
    </div>
  );
});

export function WatchPartySubtitlePanel({
  cues,
  currentTime,
  mediaKey,
  hasSubtitleSource,
  visible = true,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const activeLineRef = useRef<HTMLDivElement>(null);

  const [selection, setSelection] = useState<{
    text: string;
    sentenceContext: string;
    sentenceStart: number;
    anchor: NonNullable<ReturnType<typeof getSelectionAnchor>>;
  } | null>(null);
  const [flashcardWord, setFlashcardWord] = useState<string | null>(null);
  const [flashcardExample, setFlashcardExample] = useState("");

  const activeIdx = useMemo(
    () => (cues.length ? findActiveCueIndex(cues, currentTime) : -1),
    [cues, currentTime],
  );

  useEffect(() => {
    if (!visible || selection) {
      return;
    }
    const row = activeLineRef.current;
    const container = scrollRef.current;
    if (!row || !container) {
      return;
    }
    scrollActiveLineToCenter(container, row);
  }, [activeIdx, mediaKey, selection, visible]);

  const closeSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
    setSelection(null);
  }, []);

  const pickSelectionFromCue = useCallback(
    (
      text: string,
      cue: VttCue,
      anchor: NonNullable<ReturnType<typeof getSelectionAnchor>>,
    ) => {
      setSelection({
        text,
        sentenceContext: cue.text.trim() || text,
        sentenceStart: cue.start,
        anchor,
      });
    },
    [],
  );

  const handleMouseUp = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !rootRef.current) return;
    const range = sel.rangeCount > 0 ? sel.getRangeAt(0) : null;
    if (!range || !rootRef.current.contains(range.commonAncestorContainer)) {
      return;
    }
    const text = sel.toString().trim();
    if (!text || text.length > 120) return;
    const anchor = getSelectionAnchor(range);
    if (!anchor) return;

    let cue = cues[activeIdx >= 0 ? activeIdx : 0];
    const node = range.commonAncestorContainer;
    const lineEl =
      node instanceof Element
        ? node.closest("[data-cue-idx]")
        : node.parentElement?.closest("[data-cue-idx]");
    if (lineEl instanceof HTMLElement) {
      const idx = Number(lineEl.dataset.cueIdx);
      if (Number.isFinite(idx) && cues[idx]) {
        cue = cues[idx]!;
      }
    }
    if (!cue) return;
    pickSelectionFromCue(text, cue, anchor);
  }, [activeIdx, cues, pickSelectionFromCue]);

  useEffect(() => {
    document.addEventListener("mouseup", handleMouseUp);
    return () => document.removeEventListener("mouseup", handleMouseUp);
  }, [handleMouseUp]);

  const lookupSelection = selection
    ? { text: selection.text, sentenceContext: selection.sentenceContext }
    : null;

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
  } = useSelectionLookupPanel(lookupSelection);

  const closeLookup = useCallback(() => {
    resetLookup();
    closeSelection();
  }, [closeSelection, resetLookup]);

  const openFlashcard = useCallback(() => {
    if (!selection?.text.trim()) return;
    setFlashcardWord(selection.text.trim());
    setFlashcardExample(
      exampleWithWatchTimestamp(selection.sentenceStart, selection.sentenceContext),
    );
    closeLookup();
  }, [closeLookup, selection]);

  if (!hasSubtitleSource) {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <p className="px-4 py-10 text-center text-xs leading-relaxed text-zinc-500">
          Load an <strong className="font-semibold text-zinc-600">.srt</strong> or{" "}
          <strong className="font-semibold text-zinc-600">.vtt</strong> file from the player
          subtitle menu (CC icon), then drag to select words here — video keeps playing.
        </p>
      </div>
    );
  }

  if (cues.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 px-4 py-10">
        <Loader2 className="h-5 w-5 animate-spin text-zinc-400" aria-hidden />
        <p className="text-center text-xs text-zinc-500">Loading subtitles…</p>
      </div>
    );
  }

  return (
    <>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <div ref={rootRef} onMouseUp={handleMouseUp} className="space-y-1">
          {cues.map((cue, i) => (
            <SubtitleCueRow
              key={`${cue.start}-${i}`}
              cue={cue}
              idx={i}
              active={i === activeIdx}
              rowRef={activeLineRef}
            />
          ))}
        </div>
      </div>

      {selection?.anchor ? (
        <SelectionLookupFloating
          anchor={selection.anchor}
          positionKey={`${selection.text}:${selection.anchor.x}`}
          articleRootRef={rootRef}
          onClose={closeLookup}
          zIndex={240}
          remeasureDeps={[
            lookupOpen,
            defineResult,
            translateResult,
            defineLoading,
            translateLoading,
          ]}
          toolbar={
            <SelectionLookupToolbar
              onSearch={() => void runDefine(selection.text)}
              onTranslate={() =>
                void runTranslate(selection.text, selection.sentenceContext)
              }
              onAdd={openFlashcard}
              word={selection.text}
            />
          }
          header={
            <LookupPanelHeader
              word={selection.text}
              ipa={defineResult?.senses?.[0]?.ipaUs}
              partOfSpeech={defineResult?.senses?.[0]?.partOfSpeech}
              meaning={defineResult?.senses?.[0]?.meaning}
              loading={defineLoading || translateLoading}
              onClose={closeLookup}
            />
          }
        >
          {lookupOpen === "define" && defineResult ? (
            <div className="space-y-2 text-sm">
              {(defineExpanded ? defineResult.senses : defineResult.senses.slice(0, 2)).map(
                (s, idx) => (
                  <div key={idx}>
                    <p className="font-medium text-zinc-800 dark:text-zinc-200">{s.meaning}</p>
                    {s.examples?.[0] ? (
                      <p className="mt-0.5 text-xs text-zinc-500">{s.examples[0]}</p>
                    ) : null}
                  </div>
                ),
              )}
              {defineResult.senses.length > 2 && (
                <button
                  type="button"
                  className="text-xs font-semibold text-sky-600 dark:text-sky-400"
                  onClick={() => setDefineExpanded((v) => !v)}
                >
                  {defineExpanded ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          ) : lookupOpen === "define" && defineLoading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            </div>
          ) : lookupOpen === "define" && defineError ? (
            <p className="text-xs text-red-500">{defineError}</p>
          ) : translateResult ? (
            <TranslationDetailContent result={translateResult} />
          ) : translateLoading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
            </div>
          ) : translateError ? (
            <p className="text-xs text-red-500">{translateError}</p>
          ) : (
            <p className="text-xs text-zinc-500">
              Search for a definition, translate, or add to flashcards.
            </p>
          )}
        </SelectionLookupFloating>
      ) : null}

      {flashcardWord ? (
        <AddFlashcardModal
          initialWord={flashcardWord}
          initialExample={flashcardExample}
          onClose={() => {
            setFlashcardWord(null);
            setFlashcardExample("");
          }}
          onSaved={() => {
            appendWatchPartyWord(mediaKey, flashcardWord, flashcardExample.trim());
          }}
        />
      ) : null}
    </>
  );
}
