"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";

/**
 * Look back through the moves played on a live board with ← / →.
 * `sans` is the game so far from `startFen` (default: the initial position).
 * While looking back, `viewFen` is the position to show and the screen
 * should stop accepting moves; a new move returns to the live position.
 */
export function useMoveReplay(sans: readonly string[], startFen?: string) {
  /** Plies shown while looking back; null = live position. */
  const [cursor, setCursor] = useState<number | null>(null);
  const total = sans.length;

  useEffect(() => {
    setCursor(null);
  }, [total]);

  const viewFen = useMemo(() => {
    if (cursor == null) return null;
    const c = new Chess(startFen);
    for (const san of sans.slice(0, cursor)) {
      try {
        c.move(san);
      } catch {
        break;
      }
    }
    return c.fen();
  }, [cursor, sans, startFen]);

  const prev = useCallback(() => {
    setCursor((c) => Math.max(0, (c ?? total) - 1));
  }, [total]);
  const next = useCallback(() => {
    setCursor((c) => (c == null || c + 1 >= total ? null : c + 1));
  }, [total]);
  const first = useCallback(() => setCursor(total > 0 ? 0 : null), [total]);
  const live = useCallback(() => setCursor(null), []);

  return {
    /** True while an earlier position is shown. */
    viewing: cursor != null,
    /** Index of the highlighted move in `sans` (last played when live). */
    activePly: (cursor ?? total) - 1,
    viewFen,
    prev,
    next,
    first,
    live,
  };
}
