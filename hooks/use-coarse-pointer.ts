"use client";

import { useLayoutEffect, useState } from "react";

/**
 * True when we should disable drag-and-drop and use tap-to-move only.
 * iOS/Safari often report `pointer: fine` even on phones; combine signals.
 */
export function useCoarsePointer(): boolean {
  const [touchPrimary, setTouchPrimary] = useState(false);

  useLayoutEffect(() => {
    const sync = () => {
      const coarse = window.matchMedia("(pointer: coarse)").matches;
      const noHover = window.matchMedia("(hover: none)").matches;
      const tp = navigator.maxTouchPoints ?? 0;
      const narrow = window.innerWidth < 1024;
      setTouchPrimary(coarse || (tp > 0 && noHover) || (tp > 0 && narrow));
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
