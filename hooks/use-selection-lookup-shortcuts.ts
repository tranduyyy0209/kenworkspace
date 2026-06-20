"use client";

import { useEffect } from "react";
import { useSyncedRef } from "@/hooks/use-synced-ref";
import { isTypingTarget } from "@/lib/ielts-selection-range";

export type SelectionLookupShortcutActions = {
  onLookup?: () => void;
  onFlashcard?: () => void;
  onHighlight?: () => void;
  onUnhighlight?: () => void;
  /** Toggle keyboard move mode (M). */
  onMove?: () => void;
};

const SHORTCUT_KEYS = new Set([
  "h",
  "H",
  "f",
  "F",
  "l",
  "L",
  "m",
  "M",
  "Delete",
  "Backspace",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Escape",
]);

/** H / F / L / M / Del / arrows (move mode) — same bindings as IELTS selection toolbar. */
export function useSelectionLookupShortcuts(
  active: boolean,
  actions: SelectionLookupShortcutActions,
  options?: {
    moveMode?: boolean;
    nudge?: (dx: number, dy: number) => void;
  },
) {
  const actionsRef = useSyncedRef(actions);
  const optionsRef = useSyncedRef(options);

  useEffect(() => {
    if (!active) return;

    const onKey = (e: KeyboardEvent) => {
      if (!SHORTCUT_KEYS.has(e.key)) return;
      if (isTypingTarget(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const a = actionsRef.current;
      const opts = optionsRef.current;
      const k = e.key;

      if (k === "Escape") {
        if (opts?.moveMode && a.onMove) {
          e.preventDefault();
          e.stopPropagation();
          a.onMove();
        }
        return;
      }

      if (
        opts?.moveMode &&
        opts.nudge &&
        (k === "ArrowLeft" || k === "ArrowRight" || k === "ArrowUp" || k === "ArrowDown")
      ) {
        e.preventDefault();
        e.stopPropagation();
        const step = e.shiftKey ? 28 : 10;
        if (k === "ArrowLeft") opts.nudge(-step, 0);
        else if (k === "ArrowRight") opts.nudge(step, 0);
        else if (k === "ArrowUp") opts.nudge(0, -step);
        else if (k === "ArrowDown") opts.nudge(0, step);
        return;
      }

      if (k === "l" || k === "L") {
        if (!a.onLookup) return;
        e.preventDefault();
        a.onLookup();
        return;
      }
      if (k === "f" || k === "F") {
        if (!a.onFlashcard) return;
        e.preventDefault();
        a.onFlashcard();
        return;
      }
      if (k === "h" || k === "H") {
        if (!a.onHighlight) return;
        e.preventDefault();
        a.onHighlight();
        return;
      }
      if (k === "m" || k === "M") {
        if (!a.onMove) return;
        e.preventDefault();
        a.onMove();
        return;
      }
      if (k === "Delete" || k === "Backspace") {
        if (!a.onUnhighlight) return;
        e.preventDefault();
        a.onUnhighlight();
      }
    };

    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [active, options?.moveMode, actionsRef, optionsRef]);
}
