import { Chess } from "chess.js";

export type GamePuzzleLessonInput = {
  fen: string;
  playedUci: string | null;
  playedSan?: string | null;
  bestUci: string;
  bestSan?: string | null;
  classification: "mistake" | "blunder";
  evalBeforeCp: number | null;
  evalAfterCp: number | null;
  swingCp: number;
  fullmove: number;
  whiteName?: string | null;
  blackName?: string | null;
};

export type GamePuzzleLesson = {
  headline: string;
  contextLine: string;
  whyWrong: string;
  bestMoveLine: string;
  whyBest: string;
};

const MATE_CP = 10_000;

export function uciToSan(fen: string, uci: string): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const b = new Chess(fen);
    const m = b.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] ?? "q",
    });
    return m?.san ?? null;
  } catch {
    return null;
  }
}

export function formatEvalCpHuman(cp: number | null): string | null {
  if (cp == null) return null;
  if (Math.abs(cp) >= MATE_CP - 100) {
    const mateIn = Math.round((MATE_CP - Math.abs(cp)) / 100) || 1;
    return cp > 0 ? `winning (mate in ~${mateIn})` : `losing (mate in ~${mateIn})`;
  }
  const pawns = cp / 100;
  if (Math.abs(pawns) < 0.15) return "equal";
  const sign = pawns > 0 ? "+" : "";
  return `${sign}${pawns.toFixed(1)}`;
}

/** What a game mistake cost, from the player's side. Mate scores are stored
 *  as ±10 000 cp, so they must never be shown as "lost ~95 pawns". */
export type SwingSummary =
  | { kind: "getsMated" }
  | { kind: "missedMate" }
  | { kind: "pawns"; pawns: string }
  | { kind: "decisive" };

export function summarizeSwing(
  swingCp: number,
  evalBeforeCp: number | null | undefined,
  evalAfterCp: number | null | undefined,
  side: "w" | "b",
): SwingSummary {
  const sign = side === "w" ? 1 : -1;
  const before = evalBeforeCp == null ? null : evalBeforeCp * sign;
  const after = evalAfterCp == null ? null : evalAfterCp * sign;
  if (after != null && after <= -MATE_CP) return { kind: "getsMated" };
  if (before != null && before >= MATE_CP) return { kind: "missedMate" };
  // Unknown eval or a mate score we cannot attribute: no fake pawn count.
  if (swingCp >= MATE_CP / 2) return { kind: "decisive" };
  return { kind: "pawns", pawns: (swingCp / 100).toFixed(1) };
}

/** Human swing line — no centipawn jargon. */
export function formatSwingHuman(
  swingCp: number,
  evalBeforeCp: number | null,
  evalAfterCp: number | null,
): string {
  const before = formatEvalCpHuman(evalBeforeCp);
  const after = formatEvalCpHuman(evalAfterCp);
  if (before && after) {
    return `Position went from ${before} → ${after}`;
  }
  const pawns = Math.max(1, Math.round(swingCp / 100));
  if (pawns >= 8) return "Roughly a full piece slipped away";
  if (pawns >= 5) return `About ${pawns} pawns of value lost`;
  if (pawns >= 3) return `About ${pawns} pawns worse`;
  return "A meaningful inaccuracy";
}

function describeBestMove(fen: string, bestUci: string, bestSan?: string | null): string {
  const san = bestSan ?? uciToSan(fen, bestUci);
  if (!san) return "Play the engine's top move — it keeps the advantage.";

  try {
    const b = new Chess(fen);
    const m = b.move({
      from: bestUci.slice(0, 2),
      to: bestUci.slice(2, 4),
      promotion: bestUci[4] ?? "q",
    });
    if (!m) return `${san} is much stronger here.`;

    if (m.san.includes("#")) {
      return `${san} delivers checkmate (or forces it next).`;
    }
    if (m.san.includes("+")) {
      return `${san} gives check and keeps the initiative.`;
    }
    if (m.flags.includes("c")) {
      const captured = m.captured;
      const piece =
        captured === "q"
          ? "queen"
          : captured === "r"
            ? "rook"
            : captured === "b"
              ? "bishop"
              : captured === "n"
                ? "knight"
                : "piece";
      return `${san} wins the ${piece} (or forces a winning trade).`;
    }
    if (m.flags.includes("e")) {
      return `${san} breaks through — the engine likes this push.`;
    }
    return `${san} improves your pieces and stops the counterplay.`;
  } catch {
    return `${san} is the move the engine wanted here.`;
  }
}

function describeWhyWrong(
  input: GamePuzzleLessonInput,
  playedSan: string | null,
): string {
  const label = input.classification === "blunder" ? "blunder" : "mistake";
  const swing = formatSwingHuman(
    input.swingCp,
    input.evalBeforeCp,
    input.evalAfterCp,
  );

  if (playedSan) {
    return `In the game you played ${playedSan} — a ${label}. ${swing}.`;
  }
  return `This was a ${label} in your game. ${swing}.`;
}

export function buildGamePuzzleLesson(input: GamePuzzleLessonInput): GamePuzzleLesson {
  const playedSan =
    input.playedSan ?? (input.playedUci ? uciToSan(input.fen, input.playedUci) : null);
  const bestSan =
    input.bestSan ?? uciToSan(input.fen, input.bestUci);

  const matchup =
    input.whiteName && input.blackName
      ? `${input.whiteName} vs ${input.blackName}`
      : "your game";

  return {
    headline: formatSwingHuman(
      input.swingCp,
      input.evalBeforeCp,
      input.evalAfterCp,
    ),
    contextLine: playedSan
      ? `Move ${input.fullmove} (${matchup}) — you played ${playedSan}. Find the better move.`
      : `Move ${input.fullmove} (${matchup}) — find what you missed.`,
    whyWrong: describeWhyWrong(input, playedSan),
    bestMoveLine: bestSan ? `Better: ${bestSan}` : "Better: see the engine's first move.",
    whyBest: describeBestMove(input.fen, input.bestUci, bestSan),
  };
}

/** Game-puzzle hint level 1 — from the best move, not Lichess themes. */
export function buildGamePuzzleLevel1Hint(
  fen: string,
  bestUci: string,
): { label: string; description: string } {
  try {
    const b = new Chess(fen);
    const m = b.move({
      from: bestUci.slice(0, 2),
      to: bestUci.slice(2, 4),
      promotion: bestUci[4] ?? "q",
    });
    if (!m) {
      return {
        label: "One move",
        description: "Only the first move matters — find the strongest reply.",
      };
    }
    if (m.san.includes("#")) {
      return {
        label: "Checkmate",
        description: "Look for a forcing line that ends the game.",
      };
    }
    if (m.flags.includes("c")) {
      return {
        label: "Take something",
        description: "A capture is on — check what you can win safely.",
      };
    }
    if (m.san.includes("+")) {
      return {
        label: "Check first",
        description: "A check can force the king and open the tactic.",
      };
    }
    return {
      label: "Best move",
      description: "One strong move fixes the position — no long calculation.",
    };
  } catch {
    return {
      label: "Your game",
      description: "What should you have played instead?",
    };
  }
}
