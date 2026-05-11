"use client";

import { useEffect, useState } from "react";

/**
 * True when the primary pointer is coarse (touch). On react-chessboard,
 * drag sensors often win over piece `onClick`; squares already use
 * `onTouchEnd` for taps. Disabling drag on coarse pointers restores tap-to-move.
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const sync = () => setCoarse(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return coarse;
}
