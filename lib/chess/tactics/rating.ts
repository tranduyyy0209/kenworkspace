/**
 * Rough puzzle rating for a tactic from the user's games. These positions
 * have no Lichess rating, so difficulty is estimated from what makes a
 * puzzle hard to see: how many moves the solver must find, whether the key
 * move is quiet or a sacrifice, and whether it is forcing (checks and
 * captures are found first). Calibrated by eye against Lichess puzzles of
 * the same shape; treat it as a band, not an exact number.
 *
 * Pure module: no I/O.
 */
import { Chess } from "chess.js";
import { MOTIF_VALUE } from "./motifs";

/** Band shown by default in "Tactics from my games". */
export const TACTIC_RATING_BAND = { min: 1500, max: 1700 } as const;

export interface TacticRatingInput {
  fen: string;
  /** Solution line in UCI, solver and opponent moves alternating. */
  solutionMoves: string[];
  themes: string[];
  mateIn: number | null;
}

/**
 * A one-move blow that only takes material, or a mate in one: a free piece
 * left on the board, not a tactic worth training.
 */
export function isTrivialTactic(t: Pick<TacticRatingInput, "fen" | "solutionMoves" | "mateIn">): boolean {
  if (t.mateIn === 1) return true;
  if (t.solutionMoves.length !== 1) return false;
  const first = playFirst(t.fen, t.solutionMoves[0]!);
  return Boolean(first?.captured);
}

function playFirst(fen: string, uci: string) {
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
  } catch {
    return null;
  }
}

export function estimateTacticRating(t: TacticRatingInput): number {
  const solverMoves = Math.ceil(t.solutionMoves.length / 2);
  const themes = new Set(t.themes);
  let r = 1050 + (solverMoves - 1) * 230;

  const first = t.solutionMoves[0] ? playFirst(t.fen, t.solutionMoves[0]) : null;
  if (first) {
    const check = /[+#]/.test(first.san);
    if (!first.captured && !check) r += 230; // quiet key move: hardest to spot
    else if (check) r -= 40; // checks are looked at first
    // Giving up more than is taken on the first move.
    if (first.captured && MOTIF_VALUE[first.captured] + 1 < MOTIF_VALUE[first.piece]) r += 120;
  }

  if (themes.has("sacrifice")) r += 180;
  if (themes.has("quietMove")) r += 120;
  if (themes.has("hangingPiece")) r -= 150;
  for (const m of ["fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "smotheredMate", "backRankMate"]) {
    if (themes.has(m)) r += 40;
  }
  if (themes.has("endgame")) r += 40;
  if (t.mateIn != null) r += 60;

  return Math.round(Math.min(2600, Math.max(600, r)) / 25) * 25;
}
