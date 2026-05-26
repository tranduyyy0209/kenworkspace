"use client";

import { useEffect, type RefObject } from "react";

/** Drag-to-resize for IELTS reading passage / listening transcript vs questions panes. */
export function useIeltsExamSplitResize(
  splitRef: RefObject<HTMLDivElement | null>,
  isDraggingRef: RefObject<boolean | null>,
  setPct: (pct: number) => void,
  minPct: number,
  maxPct: number,
): void {
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current || !splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setPct(Math.max(minPct, Math.min(maxPct, pct)));
    };
    const onMouseUp = () => {
      isDraggingRef.current = false;
    };
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, [splitRef, isDraggingRef, setPct, minPct, maxPct]);
}
