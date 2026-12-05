/**
 * Extracts trainable puzzle positions from an analysed game's state tree.
 *
 * A "trainable" position is one where the user played a Mistake or Blunder
 * with a meaningful eval swing. The position BEFORE the bad move becomes
 * the puzzle FEN, and the engine's principal variation at that position
 * becomes the solution.
 *
 * Pure module: no I/O, no DB. The HTTP layer takes the array this module
 * produces and persists it.
 */
import { gameIdFromPgnSync as gameIdFromPgn } from "@/lib/chess/game-puzzle-id-server";
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import {
  getNodeChain,
  type StateTreeNode,
} from "@/lib/chess/analysis/wintrchess/types/StateTreeNode";
import { Chess } from "chess.js";
import { getTopEngineLine } from "@/lib/chess/analysis/wintrchess/types/EngineLine";
import type { Evaluation } from "@/lib/chess/analysis/wintrchess/types/Evaluation";

/** Min |eval-swing| (centipawns) for a position to be worth training.
 *  Below this is noise / classifier disagreement, not a teachable moment. */
export const MIN_SWING_CP = 150;
/** Treat a forced mate as ±10 000 cp for swing arithmetic. Any depth of
 *  mate is the same magnitude — finite cp anywhere on the other side
 *  produces a swing well over the 150-cp threshold. */
const MATE_CP = 10_000;
/** Solution line depth: player's move, the expected reply, and one more
 *  round so the puzzle shows the consequence of the fix — not just the
 *  single move — before the line runs out of engine PV to draw from. */
const MAX_SOLUTION_PLIES = 4;
/** Skip positions where the player was already this far behind (their POV,
 *  centipawns) before the mistake: fixing one move would not save the game. */
export const ALREADY_LOST_CP = -300;

export interface ExtractedGamePuzzle {
  id: string;             // gp_<gameId12>_<ply>
  gameId: string;         // <gameId12>
  ply: number;            // halfmove index, 1-based
  fullmove: number;       // chess move number
  side: "w" | "b";        // side to move at the puzzle position
  fen: string;            // position BEFORE the bad move
  solutionMoves: string[];// UCI sequence (engine PV at the position)
  playedUci: string;      // the bad move the user actually played
  classification: "mistake" | "blunder";
  /** "mistake": the player erred. "punish": the opponent had just erred
   *  (mistake/blunder) and the player missed the way to exploit it. */
  kind: "mistake" | "punish";
  /** The opponent's move that led to this position (UCI + SAN). */
  prevUci: string | null;
  prevSan: string | null;
  evalBeforeCp: number | null;  // null for mate
  evalAfterCp: number | null;
  swingCp: number;
  themes: string[];
}

export { gameIdFromPgnSync as gameIdFromPgn } from "@/lib/chess/game-puzzle-id-server";

function evalToCp(ev: Evaluation | null | undefined): number | null {
  if (!ev) return null;
  if (ev.type === "mate") {
    if (ev.value === 0) return null; // already mated
    return ev.value > 0 ? MATE_CP : -MATE_CP;
  }
  return ev.value;
}

/** Convert "FEN-after-position" knowledge into the side-to-move at the
 *  puzzle position. The puzzle FEN is parent.state.fen, so its 2nd field
 *  carries who's to move. Pulled out as a tiny helper for readability. */
function sideToMoveFromFen(fen: string): "w" | "b" {
  const turn = fen.split(" ")[1];
  return turn === "b" ? "b" : "w";
}

/** Swing (cp) above which a mistake is kept even with a quiet fix. */
const BIG_SWING_CP = 250;

/** The best move is itself a blow: mate, capture or check. */
function isTacticalMoment(
  parent: StateTreeNode,
  parentTop: NonNullable<ReturnType<typeof getTopEngineLine>>,
): boolean {
  if (parentTop.evaluation.type === "mate") return true;
  const best = parentTop.moves[0];
  if (!best?.uci) return false;
  try {
    const b = new Chess(parent.state.fen);
    const m = b.move({
      from: best.uci.slice(0, 2),
      to: best.uci.slice(2, 4),
      promotion: best.uci[4] ?? "q",
    });
    if (!m) return false;
    if (m.flags.includes("c") || m.san.includes("+") || m.san.includes("#")) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/** The player was already clearly lost before the mistake. */
function isAlreadyLost(evalBeforeCp: number | null, side: "w" | "b"): boolean {
  if (evalBeforeCp == null) return false;
  const mine = side === "w" ? evalBeforeCp : -evalBeforeCp;
  return mine <= ALREADY_LOST_CP;
}

/** The best move just takes back on the square where the opponent captured
 *  (no check): missing it is a real error, but as a puzzle it is trivial. */
function isPlainRecapture(
  parent: StateTreeNode,
  parentTop: NonNullable<ReturnType<typeof getTopEngineLine>>,
): boolean {
  const prev = parent.state.move;
  const best = parentTop.moves[0];
  if (!prev?.san?.includes("x") || !best?.uci || !best.san) return false;
  if (!best.san.includes("x") || /[+#]/.test(best.san)) return false;
  return best.uci.slice(2, 4) === prev.uci.slice(2, 4);
}

function isObviousMateInOne(parent: StateTreeNode): boolean {
  const top = getTopEngineLine(parent.state.engineLines);
  if (!top) return false;
  if (top.evaluation.type !== "mate") return false;
  if (Math.abs(top.evaluation.value) !== 1) return false;
  return top.moves.length <= 1;
}

/** Pull every trainable position from a finished game analysis. The caller
 *  is responsible for having actually run the analysis; we just read what's
 *  cached on each StateTreeNode. */
export function extractTrainablePuzzles(
  rootNode: StateTreeNode,
  options: {
    pgn: string;          // for stable game id
    initialFen?: string;  // affects fullmove math
  },
): ExtractedGamePuzzle[] {
  const gameId = gameIdFromPgn(options.pgn);
  const chain = getNodeChain(rootNode);
  const out: ExtractedGamePuzzle[] = [];

  // chain[0] is the root (no move), chain[i] = position after move i.
  // For each chain[i] with i >= 1, the parent is the position BEFORE move i.
  for (let i = 1; i < chain.length; i++) {
    const node = chain[i];
    const parent = node.parent;
    if (!parent) continue;

    const cls = node.state.classification;
    const userErred = cls === Classification.MISTAKE || cls === Classification.BLUNDER;
    // The opponent's move into this position was itself a mistake/blunder:
    // a chance to punish. Missing it counts even when it is "only" rated an
    // inaccuracy (big leads make the point-loss scale forgiving), but a
    // found punishment (best/excellent/…) is not a puzzle.
    const prevCls = parent.state.classification;
    const opponentErred =
      prevCls === Classification.MISTAKE || prevCls === Classification.BLUNDER;
    const missedPunish =
      opponentErred &&
      (userErred || cls === Classification.INACCURACY || cls === Classification.OKAY);
    if (!userErred && !missedPunish) continue;

    const move = node.state.move;
    if (!move) continue;

    const parentTop = getTopEngineLine(parent.state.engineLines);
    const nodeTop = getTopEngineLine(node.state.engineLines);
    if (!parentTop) continue; // can't form a puzzle without a known best move

    const evalBefore = evalToCp(parentTop.evaluation);
    const evalAfter = evalToCp(nodeTop?.evaluation);
    const swing =
      evalBefore != null && evalAfter != null
        ? Math.abs(evalBefore - evalAfter)
        : MATE_CP; // missing eval-after but we know it's a blunder → still trainable

    if (swing < MIN_SWING_CP) continue;
    if (isObviousMateInOne(parent)) continue;
    // Keep it when there is a blow on either side: the right move is one,
    // or the move played lets the opponent strike at once (capture/check).
    // Quiet fixes still count for blunders and big swings — "just defend"
    // is exactly the habit these puzzles train. Small quiet swings stay in
    // game review.
    const refutation = nodeTop?.moves[0]?.san ?? "";
    const allowsBlow = refutation.includes("x") || /[+#]/.test(refutation);
    if (
      !isTacticalMoment(parent, parentTop) &&
      !allowsBlow &&
      cls !== Classification.BLUNDER &&
      swing < BIG_SWING_CP
    ) continue;
    if (isAlreadyLost(evalBefore, sideToMoveFromFen(parent.state.fen))) continue;
    if (isPlainRecapture(parent, parentTop)) continue;

    const ply = i;
    const fullmove = Math.floor((ply - 1) / 2) + 1;
    const side = sideToMoveFromFen(parent.state.fen);
    const solutionMoves = parentTop.moves.slice(0, MAX_SOLUTION_PLIES).map((m) => m.uci);
    if (solutionMoves.length === 0) continue; // no PV → can't grade attempts

    const kind: "mistake" | "punish" = missedPunish ? "punish" : "mistake";
    const themes: string[] = ["from-my-games", "tactical"];
    themes.push(cls === Classification.BLUNDER ? "blunder" : "mistake");
    if (kind === "punish") themes.push("punish");
    // Tag puzzles whose engine PV ends in a mate as `mate` so they show
    // up in the same Mates filter as Lichess mate puzzles.
    const pvLeadsToMate =
      parentTop.evaluation.type === "mate" && parentTop.evaluation.value > 0;
    if (pvLeadsToMate) themes.push("mate");

    out.push({
      id: `gp_${gameId}_${ply}`,
      gameId,
      ply,
      fullmove,
      side,
      fen: parent.state.fen,
      solutionMoves,
      playedUci: move.uci,
      classification: cls === Classification.BLUNDER ? "blunder" : "mistake",
      kind,
      prevUci: parent.state.move?.uci ?? null,
      prevSan: parent.state.move?.san ?? null,
      evalBeforeCp: evalBefore,
      evalAfterCp: evalAfter,
      swingCp: swing,
      themes,
    });
  }

  return out;
}
