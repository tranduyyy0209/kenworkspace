"use client";

import { useEffect } from "react";
import type { IeltsExamSelectionPendingAction } from "@/hooks/use-ielts-exam-selection";
import { isTypingTarget } from "@/lib/ielts-selection-range";
import {
  isIeltsSelectionNoteShortcut,
  shouldIgnoreIeltsSelectionNoteShortcut,
} from "@/lib/ielts-selection-note-shortcut";

type EssayToolbarLike = {
  selectedText: string;
} | null;

/** F / L / E / N and Ctrl+I while the essay selection bubble is open. */
export function useEssayToolbarKeyboard(
  essayToolbar: EssayToolbarLike,
  opts: {
    onFlashcard: (word: string) => void;
    onPendingAction: (action: Exclude<IeltsExamSelectionPendingAction, null>) => void;
    onExplain: (word: string) => void;
  },
) {
  const { onFlashcard, onPendingAction, onExplain } = opts;

  useEffect(() => {
    if (!essayToolbar) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isIeltsSelectionNoteShortcut(e)) {
        if (shouldIgnoreIeltsSelectionNoteShortcut(e.target)) return;
        e.preventDefault();
        e.stopPropagation();
        onPendingAction("note");
        return;
      }
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const word = essayToolbar.selectedText.trim();
      const k = e.key;

      if ((k === "f" || k === "F") && word) {
        e.preventDefault();
        e.stopPropagation();
        onFlashcard(word);
      } else if (k === "l" || k === "L") {
        e.preventDefault();
        e.stopPropagation();
        onPendingAction("lookup");
      } else if ((k === "e" || k === "E") && word) {
        e.preventDefault();
        e.stopPropagation();
        onExplain(word);
      } else if (k === "n" || k === "N") {
        e.preventDefault();
        e.stopPropagation();
        onPendingAction("note");
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [essayToolbar, onFlashcard, onExplain, onPendingAction]);
}
