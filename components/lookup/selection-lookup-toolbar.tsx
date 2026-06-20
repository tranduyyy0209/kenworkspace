"use client";

import { BookOpen, Highlighter, Layers, Move, Youtube } from "lucide-react";
import { useState } from "react";
import { useLookupStackDrag } from "@/components/lookup/lookup-stack-drag-context";
import {
  SelectionBubbleAction,
  SelectionBubbleShell,
} from "@/components/lookup/selection-bubble-primitives";
import { useI18n } from "@/components/i18n-provider";
import { VocabYoutubeExamplesModal } from "@/components/vocab/VocabYoutubeExamplesModal";

type Props = {
  onLookup: () => void;
  onAdd: () => void;
  /** Selected word/phrase — shows YouTube examples button when long enough. */
  word?: string;
  showHighlight?: boolean;
  hasHighlightId?: boolean;
  onHighlight?: () => void;
  onUnhighlight?: () => void;
  /** Keyboard move mode — highlight move control. */
  moveMode?: boolean;
};

export function SelectionLookupToolbar({
  onLookup,
  onAdd,
  word,
  showHighlight = false,
  hasHighlightId = false,
  onHighlight,
  onUnhighlight,
  moveMode = false,
}: Props) {
  const { t } = useI18n();
  const drag = useLookupStackDrag();
  const trimmed = (word ?? "").trim();
  const [youtubeOpen, setYoutubeOpen] = useState(false);

  return (
    <SelectionBubbleShell
      className={moveMode ? "ring-2 ring-violet-400/80 dark:ring-violet-500/70" : undefined}
    >
      {showHighlight ? (
        <>
          <SelectionBubbleAction
            title={t("highlightButton")}
            kbd="H"
            onClick={onHighlight}
            disabled={!onHighlight}
            hoverClassName="hover:bg-amber-50 dark:hover:bg-amber-500/20"
          >
            <Highlighter className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </SelectionBubbleAction>
          {hasHighlightId ? (
            <SelectionBubbleAction
              title={t("removeHighlight")}
              kbd="Del"
              onClick={onUnhighlight}
              disabled={!onUnhighlight}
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
        title={t("selectionLookup")}
        kbd="L"
        onClick={onLookup}
        disabled={!trimmed}
        hoverClassName="hover:bg-sky-50 dark:hover:bg-sky-950/40"
      >
        <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
      </SelectionBubbleAction>
      <SelectionBubbleAction
        title={t("addFlashcardTooltip")}
        kbd="F"
        onClick={onAdd}
        disabled={!trimmed}
        hoverClassName="hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
      >
        <Layers className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
      </SelectionBubbleAction>
      {trimmed.length >= 2 ? (
        <SelectionBubbleAction
          title={t("vocabYoutubeButtonTitle")}
          onClick={() => setYoutubeOpen(true)}
          hoverClassName="hover:bg-red-50 dark:hover:bg-red-950/40"
        >
          <Youtube className="h-4 w-4 text-red-600 dark:text-red-400" />
        </SelectionBubbleAction>
      ) : null}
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
            drag.onPointerDown(e);
          }}
          onPointerMove={drag.onPointerMove}
          onPointerUp={drag.onPointerUp}
          onPointerCancel={drag.onPointerUp}
        >
          <Move className="h-4 w-4 cursor-grab text-zinc-600 active:cursor-grabbing dark:text-zinc-300" />
        </span>
      </SelectionBubbleAction>
      {trimmed.length >= 2 ? (
        <VocabYoutubeExamplesModal
          word={trimmed}
          open={youtubeOpen}
          onClose={() => setYoutubeOpen(false)}
        />
      ) : null}
    </SelectionBubbleShell>
  );
}
