import type { Metadata } from "next";

import { AnalysisClient } from "./analysis-client";

export const metadata: Metadata = {
  title: "Game Analysis · Ken Workspace",
  description: "Paste a PGN and let Stockfish review every move.",
};

export default function ChessAnalysisPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden min-w-0">
      <AnalysisClient />
    </div>
  );
}
