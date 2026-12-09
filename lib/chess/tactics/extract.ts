/**
 * "Tactics from my games": find positions in an analysed game where the
 * side to move had a clear winning blow, whoever was to move and whether
 * they found it. Labels come from ./motifs.
 *
 * A position qualifies when the engine's best move:
 *  - wins for the side to move (mate, or at least +2 pawns),
 *  - is clearly better than the second-best move (one real answer),
 *  - and actually wins material (or mates) within a few moves, measured
 *    against the material before the opponent's last move, so finishing an
 *    exchange they started does not count.
 *
 * One-move captures, mates in one and anything rated under 1500 are dropped
 * (./rating).
 *
 * Pure module: no I/O.
 */
import { Chess } from "chess.js";
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import {
  getLineGroupSibling,
  getTopEngineLine,
  type EngineLine,
} from "@/lib/chess/analysis/wintrchess/types/EngineLine";
import type { Evaluation } from "@/lib/chess/analysis/wintrchess/types/Evaluation";
import {
  getNodeChain,
  type StateTreeNode,
} from "@/lib/chess/analysis/wintrchess/types/StateTreeNode";
import { gameIdFromPgnSync as gameIdFromPgn } from "@/lib/chess/game-puzzle-id-server";
import { MOTIF_VALUE, tagTactic } from "./motifs";
import { estimateTacticRating, isTrivialTactic, MIN_TACTIC_RATING } from "./rating";

/** Best move must reach at least this for the side to move (centipawns). */
const MIN_BEST_CP = 150;
/** …and beat the second-best move by at least this much. */
const MIN_GAP_CP = 150;
/** Non-mate blows only count when the second-best move is not already winning. */
const MAX_SECOND_CP = 450;
/** Material a blow must win (pawns) to count. */
const MIN_MATERIAL_GAIN = 1;
const MATE_CP = 10_000;
const MAX_MATE_IN = 5;
const MAX_LINE_PLIES = 9;

export interface ExtractedTactic {
  id: string;            // gt_<gameId12>_<ply>
  gameId: string;
  ply: number;           // ply of the move played from this position (1-based)
  fullmove: number;
  side: "w" | "b";       // side to move = solver
  owner: "me" | "opp";   // whose blow it was
  found: boolean;        // the side to move played the blow in the game
  fen: string;
  solutionMoves: string[];
  playedUci: string;
  playedSan: string;
  prevUci: string | null;
  prevSan: string | null;
  evalCp: number | null; // best line, solver POV (null for mate)
  mateIn: number | null;
  gapCp: number;
  themes: string[];
  /** Estimated puzzle rating (./rating). */
  estRating: number;
}

const FOUND = new Set<string>([
  Classification.BRILLIANT,
  Classification.CRITICAL,
  Classification.BEST,
]);

/** Evaluation for the side to move, mate folded into ±MATE_CP. */
function pov(ev: Evaluation, side: "w" | "b"): number {
  const sign = side === "w" ? 1 : -1;
  if (ev.type === "mate") {
    if (ev.value === 0) return 0;
    const v = ev.value > 0 ? MATE_CP - Math.abs(ev.value) : -MATE_CP + Math.abs(ev.value);
    return v * sign;
  }
  return ev.value * sign;
}

function materialDiff(fen: string, me: "w" | "b"): number {
  let n = 0;
  for (const row of new Chess(fen).board()) {
    for (const c of row) {
      if (!c || c.type === "k") continue;
      n += (c.color === me ? 1 : -1) * MOTIF_VALUE[c.type];
    }
  }
  return n;
}

function play(board: Chess, uci: string): boolean {
  try {
    board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? "q" });
    return true;
  } catch {
    return false;
  }
}

/**
 * Cut the engine line where the blow is complete: at mate, or at the first
 * solver move after which the material won (vs `baseline`) holds through
 * the opponent's reply. Null when no such point exists.
 */
function buildLine(
  fen: string,
  pv: string[],
  mateIn: number | null,
  baseline: number,
): string[] | null {
  const me = fen.split(" ")[1] === "b" ? "b" : "w";
  const board = new Chess(fen);
  const out: string[] = [];
  const cap = mateIn != null ? mateIn * 2 - 1 : MAX_LINE_PLIES;
  for (let i = 0; i < pv.length && i < cap; i++) {
    if (!play(board, pv[i]!)) break;
    out.push(pv[i]!);
    if (board.isCheckmate()) return out;
    if (mateIn != null || i % 2 !== 0) continue;
    if (materialDiff(board.fen(), me) - baseline < MIN_MATERIAL_GAIN) continue;
    const next = pv[i + 1];
    if (!next) return out;
    const probe = new Chess(board.fen());
    if (!play(probe, next)) return out;
    if (materialDiff(probe.fen(), me) - baseline >= MIN_MATERIAL_GAIN) return out;
  }
  if (mateIn != null && out.length % 2 === 1) return out; // PV stopped short of mate
  return null;
}

/** Best move just takes back on the square the opponent captured on. */
function isPlainRecapture(prevUci: string | null, prevSan: string | null, best: { uci: string; san: string }): boolean {
  if (!prevUci || !prevSan?.includes("x")) return false;
  if (!best.san.includes("x") || /[+#]/.test(best.san)) return false;
  return best.uci.slice(2, 4) === prevUci.slice(2, 4);
}

export function extractTactics(
  rootNode: StateTreeNode,
  options: { pgn: string; userSide: "w" | "b" | null },
): ExtractedTactic[] {
  const gameId = gameIdFromPgn(options.pgn);
  const chain = getNodeChain(rootNode);
  const out: ExtractedTactic[] = [];
  /** Last accepted blow per side, to skip the same blow left on the board. */
  const lastBySide: Record<"w" | "b", { ply: number; uci: string } | null> = { w: null, b: null };

  for (let i = 1; i < chain.length; i++) {
    const node = chain[i]!;
    const parent = node.parent;
    const move = node.state.move;
    if (!parent || !move) continue;

    const fen = parent.state.fen;
    const side: "w" | "b" = fen.split(" ")[1] === "b" ? "b" : "w";
    const lines = parent.state.engineLines as EngineLine[];
    const top = getTopEngineLine(lines);
    if (!top || top.moves.length === 0) continue;
    const second = getLineGroupSibling(lines, top, 2);
    if (!second) continue; // a single legal move is not a puzzle

    const bestCp = pov(top.evaluation, side);
    const secondCp = pov(second.evaluation, side);
    const isMate = top.evaluation.type === "mate" && bestCp > 0;
    const mateIn = isMate ? Math.abs(top.evaluation.value) : null;
    if (bestCp < MIN_BEST_CP) continue;
    if (bestCp - secondCp < MIN_GAP_CP) continue;
    if (isMate && second.evaluation.type === "mate" && secondCp > 0) continue; // several mates
    const mateShort = mateIn != null && mateIn <= MAX_MATE_IN ? mateIn : null;
    if (mateShort == null && secondCp >= MAX_SECOND_CP) continue; // already winning anyway

    const best = top.moves[0]!;
    const prevUci = parent.state.move?.uci ?? null;
    const prevSan = parent.state.move?.san ?? null;
    if (isPlainRecapture(prevUci, prevSan, best)) continue;

    const last = lastBySide[side];
    if (last && last.uci === best.uci && i - last.ply <= 2) continue;

    // Material before the opponent's last move: finishing their exchange is not a blow.
    const grand = parent.parent?.state.fen;
    const baseline = Math.max(
      materialDiff(fen, side),
      grand ? materialDiff(grand, side) : -Infinity,
    );
    const line = buildLine(fen, top.moves.map((m) => m.uci), mateShort, baseline);
    if (!line || line.length === 0) continue;
    // A free piece or a mate in one is not worth training.
    if (isTrivialTactic({ fen, solutionMoves: line, mateIn: mateShort })) continue;

    const fullmove = Number(fen.split(" ")[5]) || Math.floor((i - 1) / 2) + 1;
    const tags = tagTactic({
      fen,
      line,
      mateIn: mateShort,
      evalCp: isMate ? null : bestCp,
      fullmove,
    });

    const themes = [...tags.motifs, tags.phase, tags.length, tags.outcome];
    const estRating = estimateTacticRating({ fen, solutionMoves: line, themes, mateIn: mateShort });
    if (estRating < MIN_TACTIC_RATING) continue;
    lastBySide[side] = { ply: i, uci: best.uci };
    const cls = node.state.classification;
    out.push({
      id: `gt_${gameId}_${i}`,
      gameId,
      ply: i,
      fullmove,
      side,
      owner: options.userSide == null || options.userSide === side ? "me" : "opp",
      found: move.uci === best.uci || (!!cls && FOUND.has(cls)),
      fen,
      solutionMoves: line,
      playedUci: move.uci,
      playedSan: move.san,
      prevUci,
      prevSan,
      evalCp: isMate ? null : bestCp,
      mateIn: mateShort,
      gapCp: Math.min(MATE_CP, Math.round(bestCp - secondCp)),
      themes,
      estRating,
    });
  }
  return out;
}
