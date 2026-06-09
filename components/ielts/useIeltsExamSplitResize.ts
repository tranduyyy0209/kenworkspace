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
    const onMove = (clientX: number) => {
      if (!isDraggingRef.current || !splitRef.current) return;
      const rect = splitRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const resizer = splitRef.current.querySelector(
        "[data-ielts-split-resizer]",
      ) as HTMLElement | null;
      const resizerW = resizer?.getBoundingClientRect().width ?? 0;
      const trackW = Math.max(1, rect.width - resizerW);
      const pct = ((clientX - rect.left) / trackW) * 100;
      setPct(Math.max(minPct, Math.min(maxPct, pct)));
    };

    const onMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      e.preventDefault();
      onMove(e.clientX);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      e.preventDefault();
      onMove(e.clientX);
    };

    const stopDrag = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", stopDrag);
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", stopDrag);
    document.addEventListener("pointercancel", stopDrag);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", stopDrag);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", stopDrag);
      document.removeEventListener("pointercancel", stopDrag);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
  }, [splitRef, isDraggingRef, setPct, minPct, maxPct]);
}

/** Call from resizer mousedown/pointerdown after setting isDraggingRef.current = true. */
export function beginIeltsExamSplitDrag(): void {
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
}
