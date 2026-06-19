"use client";

import type { ReactNode } from "react";
import { useLookupStackDragOptional } from "@/components/lookup/lookup-stack-drag-context";
import {
  Highlighter,
  Languages,
  Layers,
  MessageSquareDot,
  Move,
  Search,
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
  onSearch?: (text: string) => void;
  onTranslate?: (text: string) => void;
  onReview?: (text: string) => void;
  onNote?: () => void;
  showHighlightButtons?: boolean;
  preserveEditorSelectionOnToolbarMouseDown?: boolean;
  embedded?: boolean;
  /** Compact Notion-style bubble with keyboard hints (default when embedded). */
  compact?: boolean;
};

function Kbd({ children }: { children: string }) {
  return (
    <kbd className="ml-1 rounded border border-zinc-200 bg-zinc-50 px-1 py-px font-mono text-[9px] font-bold leading-none text-zinc-500 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
      {children}
    </kbd>
  );
}

function BubbleButton({
  title,
  kbd,
  onClick,
  disabled,
  children,
  className = "",
}: {
  title: string;
  kbd?: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Tooltip content={kbd ? `${title} (${kbd})` : title}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`flex cursor-pointer items-center gap-0.5 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-700 transition disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-200 ${className}`}
      >
        {children}
        {kbd ? <Kbd>{kbd}</Kbd> : null}
      </button>
    </Tooltip>
  );
}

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
  compact = embedded,
}: Props) {
  const { t } = useI18n();
  const stackDrag = useLookupStackDragOptional();
  const word = (flashcardText ?? selectedText).trim();
  const noteShortcutKbd = ieltsSelectionNoteShortcutLabel();

  const preserveMouseDown =
    preserveEditorSelectionOnToolbarMouseDown || embedded || compact;

  const className = embedded
    ? compact
      ? "flex items-center gap-0.5 rounded-xl border border-zinc-200 bg-white p-1 shadow-xl ring-1 ring-black/5 dark:border-zinc-600 dark:bg-zinc-800 dark:ring-white/10"
      : "flex gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
    : "fixed z-50 flex -translate-x-1/2 -translate-y-full gap-1 rounded-lg border border-zinc-200 bg-white py-1 pl-1 pr-2 shadow-lg dark:border-zinc-700 dark:bg-zinc-800";

  if (compact) {
    return (
      <div
        data-lookup-ui="toolbar"
        className={className}
        style={embedded ? undefined : { left: x, top: y }}
        onMouseDown={preserveMouseDown ? (e) => e.preventDefault() : undefined}
      >
        {showHighlightButtons ? (
          <>
            <BubbleButton
              title={t("highlightButton")}
              kbd="H"
              onClick={onHighlight}
              className="hover:bg-amber-100 dark:hover:bg-amber-500/30"
            >
              <Highlighter className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            </BubbleButton>
            {hasHighlightId ? (
              <BubbleButton
                title={t("removeHighlight")}
                kbd="Del"
                onClick={onUnhighlight}
                className="hover:bg-red-100 dark:hover:bg-red-500/30"
              >
                <span className="text-[10px] font-bold text-red-600">×</span>
              </BubbleButton>
            ) : null}
          </>
        ) : null}
        <BubbleButton
          title={t("addFlashcardTooltip")}
          kbd="F"
          onClick={() => word && onFlashcard(word)}
          disabled={!word}
          className="hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
        >
          <Layers className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        </BubbleButton>
        {onNote ? (
          <BubbleButton
            title={t("highlightNoteButton")}
            kbd={noteShortcutKbd}
            onClick={onNote}
            disabled={!selectedText}
            className="hover:bg-violet-50 dark:hover:bg-violet-950/30"
          >
            <MessageSquareDot className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
          </BubbleButton>
        ) : null}
        {onReview ? (
          <BubbleButton
            title={t("selectionExplainAi")}
            kbd="E"
            onClick={() => selectedText && onReview(selectedText)}
            disabled={!selectedText}
            className="hover:bg-sky-50 dark:hover:bg-sky-950/30"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          </BubbleButton>
        ) : onSearch ? (
          <BubbleButton
            title={t("selectionExplain")}
            kbd="E"
            onClick={() => word && onSearch(word)}
            disabled={!word}
            className="hover:bg-sky-50 dark:hover:bg-sky-950/30"
          >
            <Search className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          </BubbleButton>
        ) : null}
        {onSearch && onReview ? (
          <BubbleButton
            title={t("selectionSearchMeaning")}
            onClick={() => word && onSearch(word)}
            disabled={!word}
            className="hover:bg-zinc-100 dark:hover:bg-zinc-700"
          >
            <Search className="h-3.5 w-3.5" />
          </BubbleButton>
        ) : null}
        {onTranslate ? (
          <BubbleButton
            title={t("selectionTranslate")}
            onClick={() => word && onTranslate(word)}
            disabled={!word}
            className="hover:bg-zinc-100 dark:hover:bg-zinc-700"
          >
            <Languages className="h-3.5 w-3.5" />
          </BubbleButton>
        ) : null}
        {embedded && stackDrag ? (
          <BubbleButton
            title={t("selectionMove")}
            onClick={() => {}}
            className="hover:bg-zinc-100 dark:hover:bg-zinc-700"
          >
            <span
              className="flex"
              onPointerDown={(e) => {
                e.stopPropagation();
                stackDrag.onPointerDown(e);
              }}
              onPointerMove={stackDrag.onPointerMove}
              onPointerUp={stackDrag.onPointerUp}
              onPointerCancel={stackDrag.onPointerUp}
            >
              <Move className="h-3.5 w-3.5" />
            </span>
          </BubbleButton>
        ) : null}
      </div>
    );
  }

  return (
    <div
      data-lookup-ui="toolbar"
      className={className}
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
      {onSearch ? (
        <Tooltip content={t("selectionSearchMeaning")}>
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
        <Tooltip content={t("selectionTranslate")}>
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
        <Tooltip content={t("selectionMove")}>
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
    </div>
  );
}
