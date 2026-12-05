/**
 * Rule-based "where does this line lead?" helpers (no AI): replay engine
 * moves with chess.js and judge the end position (mate, material, eval).
 * Shared by Game Analysis (Explain) and game puzzles.
 */
import { Chess } from "chess.js";
import type { EngineMove } from "@/lib/chess/analysis/wintrchess/types/EngineLine";
import type { Evaluation } from "@/lib/chess/analysis/wintrchess/types/Evaluation";
import type { ChessTranslationKey } from "@/lib/chess/chess-i18n";
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import { PieceColour } from "@/lib/chess/analysis/wintrchess/constants/PieceColour";
import { getExpectedPointsLoss } from "@/lib/chess/analysis/wintrchess/expectedPoints";

/** Format a centipawn / mate Evaluation as a compact "+0.4" / "M3" string. */
export function formatEval(ev: Evaluation | null | undefined): string | null {
  if (!ev) return null;
  if (ev.type === "mate") {
    if (ev.value === 0) return "M";
    return `${ev.value > 0 ? "+M" : "-M"}${Math.abs(ev.value)}`;
  }
  const cp = (ev.value ?? 0) / 100;
  if (Math.abs(cp) < 0.05) return "0.0";
  return `${cp > 0 ? "+" : ""}${cp.toFixed(1)}`;
}

export interface LinePlayback {
  fens: string[];
  sans: string[];
  ucis: string[];
}

/** Replay a sequence of engine moves (UCI) from `startFen`, up to `maxPlies`.
 *  Every resulting position comes from chess.js actually making the move —
 *  nothing here is invented or hardcoded. */
export function replayMoves(
  startFen: string,
  moves: EngineMove[],
  maxPlies: number,
): LinePlayback {
  const game = new Chess(startFen);
  const fens: string[] = [];
  const sans: string[] = [];
  const ucis: string[] = [];
  for (const mv of moves.slice(0, maxPlies)) {
    const from = mv.uci.slice(0, 2);
    const to = mv.uci.slice(2, 4);
    const promotion = mv.uci.length > 4 ? mv.uci.slice(4) : undefined;
    let result;
    try {
      result = game.move({ from, to, promotion });
    } catch {
      break;
    }
    if (!result) break;
    fens.push(game.fen());
    sans.push(result.san);
    ucis.push(mv.uci);
  }
  return { fens, sans, ucis };
}

// ─── Explain: deterministic, rule-based verdict (NO AI) ─────────────────────

export const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export const PIECE_NAME_KEY: Record<string, ChessTranslationKey> = {
  p: "chessPiecePawn",
  n: "chessPieceKnight",
  b: "chessPieceBishop",
  r: "chessPieceRook",
  q: "chessPieceQueen",
};

export function pieceCounts(fen: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const ch of fen.split(" ")[0] ?? "") {
    if (/[pnbrq]/i.test(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  return counts;
}

/** White's material value minus Black's, from a real FEN (no estimation). */
export function materialValueWhiteMinusBlack(fen: string): number {
  let total = 0;
  for (const ch of fen.split(" ")[0] ?? "") {
    const lower = ch.toLowerCase();
    const value = PIECE_VALUE[lower];
    if (value) total += ch === lower ? -value : value;
  }
  return total;
}

/** The piece that best explains a real net material swing between two FENs.
 *  Checks the NET value change first (so a symmetric trade — e.g. bishop for
 *  bishop — correctly returns null instead of misreporting one side's loss),
 *  then attributes it to whichever piece type the losing side actually shed
 *  the most value in. */
export function biggestMaterialLoss(
  baselineFen: string,
  finalFen: string,
): { losingSide: "w" | "b"; pieceKey: ChessTranslationKey; pawns: number } | null {
  const swing =
    materialValueWhiteMinusBlack(finalFen) - materialValueWhiteMinusBlack(baselineFen);
  if (Math.abs(swing) < 2) return null; // even trade or no real change

  const losingSide: "w" | "b" = swing > 0 ? "b" : "w";
  const base = pieceCounts(baselineFen);
  const fin = pieceCounts(finalFen);
  const letters = losingSide === "w" ? ["Q", "R", "B", "N", "P"] : ["q", "r", "b", "n", "p"];
  let bestLetter: string | null = null;
  let bestValue = 0;
  for (const letter of letters) {
    const lost = (base[letter] ?? 0) - (fin[letter] ?? 0); // positive = lost some of this piece
    const value = PIECE_VALUE[letter.toLowerCase()] * lost;
    if (value > bestValue) {
      bestValue = value;
      bestLetter = letter;
    }
  }
  if (!bestLetter) return null;
  return {
    losingSide,
    pieceKey: PIECE_NAME_KEY[bestLetter.toLowerCase()],
    pawns: Math.abs(swing),
  };
}

export type LineVerdict =
  | { kind: "mate"; winner: "w" | "b" }
  | { kind: "material"; winner: "w" | "b"; pieceKey: ChessTranslationKey }
  | { kind: "decisive" | "edge"; winner: "w" | "b"; evalText: string }
  | { kind: "equal"; evalText: string }
  | { kind: "unknown" };

/** Deterministic, rule-based read of how a variation ends: checkmate →
 *  material swing → decisive/edge eval → roughly equal → unknown (no data).
 *  Every branch is backed by a real chess.js position or a real engine
 *  evaluation; nothing is generated or guessed.
 *
 *  `finalEval` is already White's-POV (engine.ts normalizes every score at
 *  the source: `if (this.position.includes(" b ")) evaluationScore = -evaluationScore`)
 *  so it's used as-is — no further perspective flip here. */
export function computeLineVerdict(
  baselineFen: string,
  finalFen: string,
  finalEval: Evaluation | null | undefined,
): LineVerdict {
  const board = new Chess(finalFen);
  if (board.isCheckmate()) {
    // Side to move at the final position is the one who got mated.
    return { kind: "mate", winner: board.turn() === "w" ? "b" : "w" };
  }
  const loss = biggestMaterialLoss(baselineFen, finalFen);
  if (loss) {
    return {
      kind: "material",
      winner: loss.losingSide === "w" ? "b" : "w",
      pieceKey: loss.pieceKey,
    };
  }
  const whiteEval = finalEval ?? null;
  if (!whiteEval) return { kind: "unknown" };
  if (whiteEval.type === "mate") {
    return { kind: "mate", winner: whiteEval.value > 0 ? "w" : "b" };
  }
  const evalText = formatEval(whiteEval) ?? "0.0";
  const cp = Math.abs(whiteEval.value);
  if (cp >= 300) {
    return { kind: "decisive", winner: whiteEval.value > 0 ? "w" : "b", evalText };
  }
  if (cp >= 100) {
    return { kind: "edge", winner: whiteEval.value > 0 ? "w" : "b", evalText };
  }
  return { kind: "equal", evalText };
}


export function renderLineVerdict(
  verdict: LineVerdict,
  ct: (k: ChessTranslationKey) => string,
  ctf: (k: ChessTranslationKey, params: Record<string, string | number>) => string,
): string {
  const sideName = (side: "w" | "b") =>
    side === "w" ? ct("chessAnalysisWhite") : ct("chessAnalysisBlack");
  switch (verdict.kind) {
    case "mate":
      return ctf("chessReviewResultMate", { side: sideName(verdict.winner) });
    case "material":
      return ctf("chessReviewResultMaterial", {
        side: sideName(verdict.winner),
        piece: ct(verdict.pieceKey),
      });
    case "decisive":
      return ctf("chessReviewResultDecisive", {
        side: sideName(verdict.winner),
        eval: verdict.evalText,
      });
    case "edge":
      return ctf("chessReviewResultEdge", {
        side: sideName(verdict.winner),
        eval: verdict.evalText,
      });
    case "equal":
      return ctf("chessReviewResultEqual", { eval: verdict.evalText });
    case "unknown":
    default:
      return ct("chessReviewResultUnknown");
  }
}

/**
 * Classify one move from engine evals before and after it (both White's
 * POV), with the same thresholds as Game Analysis (WintrChess point loss).
 * Used to accept a move that differs from the engine's but is still fine.
 */
export function classifyMoveByEval(
  before: Evaluation,
  after: Evaluation,
  mover: "w" | "b",
): Classification {
  const sign = mover === "w" ? 1 : -1;
  const beforeSubj = before.value * sign;
  const afterSubj = after.value * sign;

  if (before.type === "mate" && after.type === "mate") {
    if (beforeSubj > 0 && afterSubj < 0) {
      return afterSubj < -3 ? Classification.MISTAKE : Classification.BLUNDER;
    }
    const mateLoss = (after.value - before.value) * sign;
    if (mateLoss < 0 || (mateLoss === 0 && afterSubj < 0)) return Classification.BEST;
    if (mateLoss < 2) return Classification.EXCELLENT;
    if (mateLoss < 7) return Classification.OKAY;
    return Classification.INACCURACY;
  }
  if (before.type === "mate" && after.type === "centipawn") {
    if (afterSubj >= 800) return Classification.EXCELLENT;
    if (afterSubj >= 400) return Classification.OKAY;
    if (afterSubj >= 200) return Classification.INACCURACY;
    if (afterSubj >= 0) return Classification.MISTAKE;
    return Classification.BLUNDER;
  }
  if (before.type === "centipawn" && after.type === "mate") {
    if (afterSubj > 0) return Classification.BEST;
    if (afterSubj >= -2) return Classification.BLUNDER;
    if (afterSubj >= -5) return Classification.MISTAKE;
    return Classification.INACCURACY;
  }
  const loss = getExpectedPointsLoss(
    before,
    after,
    mover === "w" ? PieceColour.WHITE : PieceColour.BLACK,
  );
  if (loss < 0.01) return Classification.BEST;
  if (loss < 0.045) return Classification.EXCELLENT;
  if (loss < 0.08) return Classification.OKAY;
  if (loss < 0.12) return Classification.INACCURACY;
  if (loss < 0.22) return Classification.MISTAKE;
  return Classification.BLUNDER;
}

export type Threat =
  | { kind: "mate"; san: string }
  | { kind: "material"; san: string; piece: string; square: string };

/**
 * What the side that just moved threatens next: pretend it may move again
 * (a "null move") and look for a mate in one, or a capture that wins
 * material (undefended target, or a higher-value piece). Rule-based: every
 * move comes from chess.js, nothing is guessed.
 */
export function findThreat(fen: string): Threat | null {
  let board: Chess;
  try {
    board = new Chess(fen);
  } catch {
    return null;
  }
  // A side in check must answer it; the check itself is the threat.
  if (board.isCheck() || board.isGameOver()) return null;
  const parts = fen.split(" ");
  parts[1] = parts[1] === "w" ? "b" : "w";
  parts[3] = "-";
  let flipped: Chess;
  try {
    flipped = new Chess(parts.join(" "));
  } catch {
    return null;
  }
  let best: Threat | null = null;
  let bestGain = 0;
  for (const m of flipped.moves({ verbose: true })) {
    flipped.move(m);
    if (flipped.isCheckmate()) {
      flipped.undo();
      return { kind: "mate", san: m.san };
    }
    if (m.captured) {
      const gain = PIECE_VALUE[m.captured] ?? 0;
      const risk = m.piece === "k" ? 0 : (PIECE_VALUE[m.piece] ?? 0);
      const defended = flipped.moves({ verbose: true }).some((r) => r.to === m.to);
      const net = defended ? gain - risk : gain;
      if (net >= 2 && net > bestGain) {
        bestGain = net;
        best = { kind: "material", san: m.san, piece: m.captured, square: m.to };
      }
    }
    flipped.undo();
  }
  return best;
}
