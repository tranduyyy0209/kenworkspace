"use client";

import { useLookupStackDragOptional } from "@/components/lookup/lookup-stack-drag-context";
import {
  SelectionBubbleAction,
  SelectionBubbleShell,
} from "@/components/lookup/selection-bubble-primitives";
import {
  BookOpen,
  Highlighter,
  Layers,
  MessageSquareDot,
  Move,
  Sparkles,
} from "lucide-react";
import { useI18n } from "@/components/i18n-provider";
import { ieltsSelectionNoteShortcutLabel } from "@/lib/ielts-selection-note-shortcut";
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
  onLookup?: (text: string) => void;
  onReview?: (text: string) => void;
  onNote?: () => void;
  showHighlightButtons?: boolean;
  preserveEditorSelectionOnToolbarMouseDown?: boolean;
  embedded?: boolean;
  /** Compact Notion-style bubble with keyboard hints (default when embedded). */
  compact?: boolean;
  /** Active keyboard move mode (M). */
  moveMode?: boolean;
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
  onLookup,
  onReview,
  onNote,
  showHighlightButtons = true,
  preserveEditorSelectionOnToolbarMouseDown = false,
  embedded = false,
  compact = embedded,
  moveMode = false,
}: Props) {
  const { t } = useI18n();
  const stackDrag = useLookupStackDragOptional();
  const word = (flashcardText ?? selectedText).trim();
  const noteShortcutKbd = ieltsSelectionNoteShortcutLabel();

  const preserveMouseDown =
    preserveEditorSelectionOnToolbarMouseDown || embedded || compact;

  const legacyClassName = embedded
    ? "flex gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
    : "fixed z-50 flex -translate-x-1/2 -translate-y-full gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800";

  if (compact) {
    return (
      <SelectionBubbleShell
        className={
          moveMode ? "ring-2 ring-violet-400/80 dark:ring-violet-500/70" : undefined
        }
        fixedStyle={
          embedded ? undefined : { position: "fixed", left: x, top: y }
        }
        onMouseDown={preserveMouseDown ? (e) => e.preventDefault() : undefined}
      >
        {showHighlightButtons ? (
          <>
            <SelectionBubbleAction
              title={t("highlightButton")}
              kbd="H"
              onClick={onHighlight}
              hoverClassName="hover:bg-amber-50 dark:hover:bg-amber-500/20"
            >
              <Highlighter className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            </SelectionBubbleAction>
            {hasHighlightId ? (
              <SelectionBubbleAction
                title={t("removeHighlight")}
                kbd="Del"
                onClick={onUnhighlight}
                hoverClassName="hover:bg-red-50 dark:hover:bg-red-500/20"
              >
                <span className="flex h-4 w-4 items-center justify-center text-sm font-bold leading-none text-red-600 dark:text-red-400">
                  ×
                </span>
              </SelectionBubbleAction>
            ) : null}
          </>
        ) : null}
        <SelectionBubbleAction
          title={t("addFlashcardTooltip")}
          kbd="F"
          onClick={() => word && onFlashcard(word)}
          disabled={!word}
          hoverClassName="hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
        >
          <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        </SelectionBubbleAction>
        {onNote ? (
          <SelectionBubbleAction
            title={t("highlightNoteButton")}
            kbd={noteShortcutKbd}
            onClick={onNote}
            disabled={!selectedText}
            hoverClassName="hover:bg-violet-50 dark:hover:bg-violet-950/40"
          >
            <MessageSquareDot className="h-4 w-4 text-violet-600 dark:text-violet-400" />
          </SelectionBubbleAction>
        ) : null}
        {onLookup ? (
          <SelectionBubbleAction
            title={t("selectionLookup")}
            kbd="L"
            onClick={() => word && onLookup(word)}
            disabled={!word}
            hoverClassName="hover:bg-sky-50 dark:hover:bg-sky-950/40"
          >
            <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </SelectionBubbleAction>
        ) : null}
        {onReview ? (
          <SelectionBubbleAction
            title={t("selectionExplainAi")}
            kbd="E"
            onClick={() => selectedText && onReview(selectedText)}
            disabled={!selectedText}
            hoverClassName="hover:bg-sky-50 dark:hover:bg-sky-950/40"
          >
            <Sparkles className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </SelectionBubbleAction>
        ) : null}
        {embedded && stackDrag ? (
          <SelectionBubbleAction
            title={t("selectionMoveHint")}
            kbd="M"
            onClick={() => {}}
            hoverClassName={
              moveMode
                ? "bg-violet-100 dark:bg-violet-950/50"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-700/60"
            }
            onMouseDown={(e) => e.preventDefault()}
          >
            <span
              className="flex touch-none"
              onPointerDown={(e) => {
                e.stopPropagation();
                stackDrag.onPointerDown(e);
              }}
              onPointerMove={stackDrag.onPointerMove}
              onPointerUp={stackDrag.onPointerUp}
              onPointerCancel={stackDrag.onPointerUp}
            >
              <Move className="h-4 w-4 cursor-grab text-zinc-600 active:cursor-grabbing dark:text-zinc-300" />
            </span>
          </SelectionBubbleAction>
        ) : null}
      </SelectionBubbleShell>
    );
  }

  return (
    <div
      data-lookup-ui="toolbar"
      className={legacyClassName}
      style={embedded ? undefined : { left: x, top: y }}
      onMouseDown={preserveMouseDown ? (e) => e.preventDefault() : undefined}
    >
      {showHighlightButtons && (
        <>
          <Tooltip content={t("highlightButton")}>
            <button
              type="button"
              onClick={onHighlight}
              className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-amber-100 dark:text-zinc-200 dark:hover:bg-amber-500/30"
            >
              <Highlighter className="h-3.5 w-3.5" />
              {t("highlightButton")}
            </button>
          </Tooltip>
          {hasHighlightId && (
            <Tooltip content={t("removeHighlight")}>
              <button
                type="button"
                onClick={onUnhighlight}
                className="cursor-pointer rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-red-100 dark:text-zinc-200 dark:hover:bg-red-500/30"
              >
                {t("unhighlightButton")}
              </button>
            </Tooltip>
          )}
        </>
      )}
      {onLookup ? (
        <Tooltip content={`${t("selectionLookup")} (L)`}>
          <button
            type="button"
            onClick={() => word && onLookup(word)}
            disabled={!word}
            className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-sky-50 hover:text-sky-900 dark:text-zinc-200 dark:hover:bg-sky-950/30 dark:hover:text-sky-200 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BookOpen className="h-3.5 w-3.5" />
            {t("selectionLookup")}
          </button>
        </Tooltip>
      ) : null}
      <Tooltip content={t("addFlashcardTooltip")}>
        <button
          type="button"
          onClick={() => word && onFlashcard(word)}
          disabled={!word}
          className="flex cursor-pointer items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-emerald-50 hover:text-emerald-800 dark:text-zinc-200 dark:hover:bg-emerald-950/30 dark:hover:text-emerald-200 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Layers className="h-3.5 w-3.5" />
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
        <Tooltip content={`${t("highlightNoteButton")} (${noteShortcutKbd})`}>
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
        <Tooltip content={t("selectionMoveHint")}>
          <button
            type="button"
            className={`flex cursor-grab touch-none items-center gap-1.5 rounded px-2 py-1 text-xs font-medium text-zinc-700 active:cursor-grabbing dark:text-zinc-200 ${
              moveMode
                ? "bg-violet-100 dark:bg-violet-950/50"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-500/30"
            }`}
            onPointerDown={(e) => {
              e.stopPropagation();
              stackDrag.onPointerDown(e);
            }}
            onPointerMove={stackDrag.onPointerMove}
            onPointerUp={stackDrag.onPointerUp}
            onPointerCancel={stackDrag.onPointerUp}
          >
            <Move className="h-3.5 w-3.5" />
            {t("selectionMove")}
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}
