/**
 * Per-game statistics for the stats page, computed from an analysed game
 * tree (classifications + engine lines) and the game's tactics.
 *
 * Pure module: no I/O.
 */
import { Classification } from "@/lib/chess/analysis/wintrchess/constants/Classification";
import { getGameAccuracy } from "@/lib/chess/analysis/wintrchess/accuracy";
import { getTopEngineLine, type EngineLine } from "@/lib/chess/analysis/wintrchess/types/EngineLine";
import { getNodeChain, type StateTreeNode } from "@/lib/chess/analysis/wintrchess/types/StateTreeNode";
import { gameIdFromPgnSync as gameIdFromPgn } from "@/lib/chess/game-puzzle-id-server";
import { gamePhase, TACTIC_MOTIFS } from "@/lib/chess/tactics/motifs";
import type { ExtractedTactic } from "@/lib/chess/tactics/extract";

/** "Was winning": the user's eval reached at least this (centipawns). */
export const WINNING_CP = 300;

export type Phase = "opening" | "middlegame" | "endgame";
export type PhaseCounts = Record<Phase, number>;

export interface GameStats {
  gameId: string;
  sourceUrl: string | null;
  playedAt: string | null;  // ISO
  timeClass: string;        // rapid / blitz / bullet / daily / other
  side: "w" | "b";
  result: "win" | "loss" | "draw";
  myRating: number | null;
  oppRating: number | null;
  opponent: string | null;
  accuracy: number | null;
  moves: number;            // user's moves
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  /** User's mistakes + blunders by phase. */
  errorPhases: PhaseCounts;
  allowedHit: number;       // opponent had a winning blow and played it
  allowedMissed: number;    // …and missed it
  myFound: number;          // user had a winning blow and played it
  myMissed: number;         // …and missed it
  /** Motifs of the blows the user allowed (opponent's tactics). */
  allowedMotifs: Record<string, number>;
  /** Motifs of the user's missed blows. */
  missedMotifs: Record<string, number>;
  maxEvalCp: number;        // best eval the user reached (mate folded to 10000)
  wasWinning: boolean;      // reached ≥ WINNING_CP and did not win
}

const header = (pgn: string, key: string) => pgn.match(new RegExp(`\\[${key} "([^"]*)"\\]`))?.[1] ?? "";

function timeClassOf(tc: string): string {
  if (!tc || tc === "-") return "other";
  if (tc.includes("/")) return "daily";
  const [base, inc] = tc.split("+").map(Number);
  const est = (base || 0) + 40 * (inc || 0);
  if (est < 180) return "bullet";
  if (est < 600) return "blitz";
  return "rapid";
}

function playedAtOf(pgn: string): string | null {
  const d = header(pgn, "UTCDate") || header(pgn, "Date");
  const t = header(pgn, "UTCTime") || header(pgn, "StartTime") || "00:00:00";
  const m = d.match(/^(\d{4})\.(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${t}Z`;
  return Number.isNaN(Date.parse(iso)) ? null : new Date(iso).toISOString();
}

function count(into: Record<string, number>, keys: string[]) {
  for (const k of keys) into[k] = (into[k] ?? 0) + 1;
}

/** Null when the result is unknown (an unfinished game). */
export function computeGameStats(
  rootNode: StateTreeNode,
  input: { pgn: string; side: "w" | "b"; sourceUrl: string | null; tactics: ExtractedTactic[] },
): GameStats | null {
  const { pgn, side } = input;
  const res = header(pgn, "Result");
  const result: GameStats["result"] | null =
    res === "1/2-1/2" ? "draw" : res === "1-0" ? (side === "w" ? "win" : "loss") : res === "0-1" ? (side === "b" ? "win" : "loss") : null;
  if (!result) return null;

  const chain = getNodeChain(rootNode);
  let moves = 0, inaccuracies = 0, mistakes = 0, blunders = 0, maxEvalCp = -Infinity;
  const errorPhases: PhaseCounts = { opening: 0, middlegame: 0, endgame: 0 };
  for (let i = 1; i < chain.length; i++) {
    const node = chain[i]!;
    const parent = node.parent;
    if (!parent || !node.state.move) continue;
    const fen = parent.state.fen;
    const mover = fen.split(" ")[1] === "b" ? "b" : "w";

    // Best eval the user reached (from the engine's view of every position).
    const top = getTopEngineLine(node.state.engineLines as EngineLine[]);
    if (top) {
      const ev = top.evaluation;
      const white = ev.type === "mate" ? (ev.value === 0 ? 0 : Math.sign(ev.value) * 10_000) : ev.value;
      maxEvalCp = Math.max(maxEvalCp, side === "w" ? white : -white);
    }

    if (mover !== side) continue;
    moves++;
    const cls = node.state.classification;
    if (cls === Classification.INACCURACY) inaccuracies++;
    if (cls === Classification.MISTAKE) mistakes++;
    if (cls === Classification.BLUNDER) blunders++;
    if (cls === Classification.MISTAKE || cls === Classification.BLUNDER) {
      errorPhases[gamePhase(fen, Number(fen.split(" ")[5]) || 1)]++;
    }
  }

  const motifSet = new Set<string>(TACTIC_MOTIFS.filter((m) => !m.startsWith("mateIn")));
  const motifsOf = (t: ExtractedTactic) => {
    const ms = t.themes.filter((k) => motifSet.has(k));
    return t.mateIn != null || t.themes.includes("mate") ? [...ms, "mate"] : ms;
  };
  const allowedMotifs: Record<string, number> = {};
  const missedMotifs: Record<string, number> = {};
  let allowedHit = 0, allowedMissed = 0, myFound = 0, myMissed = 0;
  for (const t of input.tactics) {
    if (t.side !== side) {
      if (t.found) allowedHit++;
      else allowedMissed++;
      count(allowedMotifs, motifsOf(t));
    } else if (t.found) myFound++;
    else {
      myMissed++;
      count(missedMotifs, motifsOf(t));
    }
  }

  let accuracy: number | null = null;
  try {
    const acc = getGameAccuracy(rootNode);
    const a = side === "w" ? acc.white : acc.black;
    accuracy = Number.isFinite(a) ? Math.round(a * 10) / 10 : null;
  } catch {
    accuracy = null;
  }

  const rating = (k: string) => Number(header(pgn, k)) || null;
  const best = Number.isFinite(maxEvalCp) ? Math.round(maxEvalCp) : 0;
  return {
    gameId: gameIdFromPgn(pgn),
    sourceUrl: input.sourceUrl ?? (header(pgn, "Link") || null),
    playedAt: playedAtOf(pgn),
    timeClass: timeClassOf(header(pgn, "TimeControl")),
    side,
    result,
    myRating: rating(side === "w" ? "WhiteElo" : "BlackElo"),
    oppRating: rating(side === "w" ? "BlackElo" : "WhiteElo"),
    opponent: header(pgn, side === "w" ? "Black" : "White") || null,
    accuracy,
    moves,
    inaccuracies,
    mistakes,
    blunders,
    errorPhases,
    allowedHit,
    allowedMissed,
    myFound,
    myMissed,
    allowedMotifs,
    missedMotifs,
    maxEvalCp: best,
    wasWinning: best >= WINNING_CP && result !== "win",
  };
}
