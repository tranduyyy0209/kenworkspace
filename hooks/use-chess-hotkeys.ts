"use client";

import { useEffect, useRef, useLayoutEffect } from "react";

/**
 * Keyboard shortcuts for a chess screen. Keys are KeyboardEvent.key values
 * ("ArrowLeft", "Enter", "r", …); a handler returning false lets the key
 * through. Ignored while typing in a field or with a modifier held, and
 * Enter is left to a focused button or link so it is not handled twice.
 */
export function useChessHotkeys(
  keys: Partial<Record<string, (() => void | boolean) | null | undefined | false>>,
  enabled = true,
): void {
  const ref = useRef(keys);
  useLayoutEffect(() => {
    ref.current = keys;
  });

  useEffect(() => {
    if (!enabled) return;
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      const tag = t?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t?.isContentEditable) return;
      if (e.key === "Enter" && (tag === "BUTTON" || tag === "A")) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      const fn = ref.current[k];
      if (!fn) return;
      if (fn() === false) return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);
}
