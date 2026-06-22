"use client";

import type { ReactNode } from "react";

import { CHESS_LIST_INNER_NARROW } from "@/components/chess/chess-theme";

/** Inner column for studies / training list pages — matches endgame trainer width. */
export function ChessStudiesInner({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mx-auto flex w-full flex-col gap-4 py-4 ${className}`.trim()}
      style={{ maxWidth: CHESS_LIST_INNER_NARROW }}
    >
      {children}
    </div>
  );
}
