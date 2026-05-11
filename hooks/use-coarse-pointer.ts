"use client";

import { useLayoutEffect, useState } from "react";

/**
 * True when we should disable drag-and-drop and use tap-to-move only.
 *
 * Detection strategy (combined signals to handle iOS Safari's `pointer: fine` bug):
 *  1. `pointer: coarse` — standard coarse-pointer devices (most Android)
 *  2. `maxTouchPoints > 0 && hover: none` — touch screen with no hover (phones/tablets)
 *  3. `maxTouchPoints > 0 && narrow viewport` — touch device in narrow viewport
 *  4. `'ontouchstart' in window` — legacy fallback for older iOS/Android browsers
 */
export function useCoarsePointer(): boolean {
  const [touchPrimary, setTouchPrimary] = useState(false);

  useLayoutEffect(() => {
    const sync = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const noHover = window.matchMedia("(hover: none)").matches;
      const tp = navigator.maxTouchPoints ?? 0;
      const narrow = window.innerWidth < 1024;
      const hasOntouchstart = "ontouchstart" in window;
      setTouchPrimary(
        coarse ||
        (tp > 0 && noHover) ||
        (tp > 0 && narrow) ||
        (hasOntouchstart && noHover),
      );
    };
    sync();
    const queries = ["(pointer: coarse)", "(hover: none)", "(pointer: fine)"].map((q) =>
      window.matchMedia(q),
    );
    queries.forEach((mq) => mq.addEventListener("change", sync));
    window.addEventListener("resize", sync);
    return () => {
      queries.forEach((mq) => mq.removeEventListener("change", sync));
      window.removeEventListener("resize", sync);
    };
  }, []);

  return touchPrimary;
}
