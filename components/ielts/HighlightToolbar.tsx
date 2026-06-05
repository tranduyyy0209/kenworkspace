"use client";
import { useLookupStackDragOptional } from "@/components/lookup/lookup-stack-drag-context";
import { Highlighter, Languages, Layers, MessageSquareDot, Move, Search } from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";
type Props = {
    x: number;
    y: number;
    hasHighlightId: boolean;
    selectedText: string;
    flashcardText?: string;
    onHighlight: () => void;
    onUnhighlight: () => void;
    onFlashcard: (word: string) => void;
    /** Optional lookup actions (dictionary / translate) shown on select. */
    onSearch?: (text: string) => void;
    onTranslate?: (text: string) => void;
    /** Show AI inline review for the selected text. */
    onReview?: (text: string) => void;
    /** Open a user note on the selection (saved as highlight comment). */
    onNote?: () => void;
    showHighlightButtons?: boolean;
    /** Keeps editor text selected so document mouseup does not clear the toolbar before click. */
    preserveEditorSelectionOnToolbarMouseDown?: boolean;
    /** Render inline (no fixed positioning) inside SelectionLookupFloating. */
    embedded?: boolean;
};
export function HighlightToolbar({
    x,
    y,
    hasHighlightId,
    selectedText,
    flashcardText,
    onHighlight,
    onUnhighlight,
    onFlashcard,
    onSearch,
    onTranslate,
    onReview,
    onNote,
    showHighlightButtons = true,
    preserveEditorSelectionOnToolbarMouseDown = false,
    embedded = false,
}: Props) {
    const { t } = useI18n();
    const stackDrag = useLookupStackDragOptional();
    const word = (flashcardText ?? selectedText).trim();
    const className = embedded
        ? "flex gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
        : "fixed z-50 flex -translate-x-1/2 -translate-y-full gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800";
    return (<div data-lookup-ui="toolbar" className={className} style={embedded ? undefined : { left: x, top: y }} onMouseDown={preserveEditorSelectionOnToolbarMouseDown ? (e) => e.preventDefault() : undefined}>
      {showHighlightButtons && (<>
          <Tooltip content={t("highlightButton")}>
            <button type="button" onClick={onHighlight} className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-amber-100 dark:text-zinc-200 dark:hover:bg-amber-500/30">
              <Highlighter className="h-3.5 w-3.5"/>
              {t("highlightButton")}
            </button>
          </Tooltip>
          {hasHighlightId && (<Tooltip content={t("removeHighlight")}>
              <button type="button" onClick={onUnhighlight} className="cursor-pointer rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-red-100 dark:text-zinc-200 dark:hover:bg-red-500/30">
                {t("unhighlightButton")}
              </button>
            </Tooltip>)}
        </>)}
      {onSearch ? (
        <Tooltip content="Search meaning">
          <button
            type="button"
            onClick={() => word && onSearch(word)}
            disabled={!word}
            className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-500/30 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-3.5 w-3.5" />
            Search
          </button>
        </Tooltip>
      ) : null}
      {onTranslate ? (
        <Tooltip content="Translate">
          <button
            type="button"
            onClick={() => word && onTranslate(word)}
            disabled={!word}
            className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-sky-50 hover:text-sky-900 dark:text-zinc-200 dark:hover:bg-sky-950/30 dark:hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Languages className="h-3.5 w-3.5" />
            Translate
          </button>
        </Tooltip>
      ) : null}
      <Tooltip content={t("addFlashcardTooltip")}>
        <button type="button" onClick={() => word && onFlashcard(word)} disabled={!word} className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-zinc-200 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-50">
          <Layers className="h-3.5 w-3.5"/>
          {t("flashcardButton")}
        </button>
      </Tooltip>
      {onReview ? (
        <Tooltip content={t("inlineReviewButton")}>
          <button
            type="button"
            onClick={() => selectedText && onReview(selectedText)}
            disabled={!selectedText}
            className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-violet-50 hover:text-violet-800 dark:text-zinc-200 dark:hover:bg-violet-950/30 dark:hover:text-violet-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageSquareDot className="h-3.5 w-3.5" />
            {t("inlineReviewButton")}
          </button>
        </Tooltip>
      ) : null}
      {onNote ? (
        <Tooltip content={t("highlightNoteButton")}>
          <button
            type="button"
            onClick={onNote}
            disabled={!selectedText}
            className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-amber-50 hover:text-amber-900 dark:text-zinc-200 dark:hover:bg-amber-950/30 dark:hover:text-amber-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MessageSquareDot className="h-3.5 w-3.5" />
            {t("highlightNoteButton")}
          </button>
        </Tooltip>
      ) : null}
      {embedded && stackDrag ? (
        <Tooltip content="Move">
          <button
            type="button"
            className="flex cursor-grab touch-none items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 active:cursor-grabbing hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-500/30"
            onPointerDown={(e) => {
              e.stopPropagation();
              stackDrag.onPointerDown(e);
            }}
            onPointerMove={stackDrag.onPointerMove}
            onPointerUp={stackDrag.onPointerUp}
            onPointerCancel={stackDrag.onPointerUp}
          >
            <Move className="h-3.5 w-3.5" />
            Move
          </button>
        </Tooltip>
      ) : null}
    </div>);
}
