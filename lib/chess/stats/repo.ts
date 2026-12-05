/**
 * Storage for game statistics (public.chess_game_stats,
 * scripts/sql/chess_game_stats.sql).
 */
import { pgRows } from "@/lib/chess/puzzles-api/db";
import type { GameStats, PhaseCounts } from "./compute";

const UNDEFINED_TABLE = "42P01";

/** The migration has not been run yet. */
export function isStatsTableMissing(e: unknown): boolean {
  return (e as { code?: string } | null)?.code === UNDEFINED_TABLE;
}

export async function persistGameStats(userId: string, s: GameStats): Promise<void> {
  await pgRows(
    `INSERT INTO public.chess_game_stats
       (user_id, game_id, source_url, played_at, time_class, side, result, my_rating, opp_rating,
        opponent, accuracy, moves, inaccuracies, mistakes, blunders, error_phases, allowed_hit,
        allowed_missed, my_found, my_missed, allowed_motifs, missed_motifs, max_eval_cp, was_winning)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
     ON CONFLICT (user_id, game_id) DO UPDATE SET
       source_url = EXCLUDED.source_url, played_at = EXCLUDED.played_at,
       time_class = EXCLUDED.time_class, side = EXCLUDED.side, result = EXCLUDED.result,
       my_rating = EXCLUDED.my_rating, opp_rating = EXCLUDED.opp_rating, opponent = EXCLUDED.opponent,
       accuracy = EXCLUDED.accuracy, moves = EXCLUDED.moves, inaccuracies = EXCLUDED.inaccuracies,
       mistakes = EXCLUDED.mistakes, blunders = EXCLUDED.blunders, error_phases = EXCLUDED.error_phases,
       allowed_hit = EXCLUDED.allowed_hit, allowed_missed = EXCLUDED.allowed_missed,
       my_found = EXCLUDED.my_found, my_missed = EXCLUDED.my_missed,
       allowed_motifs = EXCLUDED.allowed_motifs, missed_motifs = EXCLUDED.missed_motifs,
       max_eval_cp = EXCLUDED.max_eval_cp, was_winning = EXCLUDED.was_winning, updated_at = now()`,
    [
      userId, s.gameId, s.sourceUrl, s.playedAt, s.timeClass, s.side, s.result, s.myRating, s.oppRating,
      s.opponent, s.accuracy, s.moves, s.inaccuracies, s.mistakes, s.blunders, JSON.stringify(s.errorPhases),
      s.allowedHit, s.allowedMissed, s.myFound, s.myMissed, JSON.stringify(s.allowedMotifs),
      JSON.stringify(s.missedMotifs), s.maxEvalCp, s.wasWinning,
    ],
  );
}

interface StatsRow {
  game_id: string;
  source_url: string | null;
  played_at: Date | null;
  time_class: string;
  side: "w" | "b";
  result: "win" | "loss" | "draw";
  my_rating: number | null;
  opp_rating: number | null;
  opponent: string | null;
  accuracy: number | null;
  moves: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  error_phases: Partial<PhaseCounts> | null;
  allowed_hit: number;
  allowed_missed: number;
  my_found: number;
  my_missed: number;
  allowed_motifs: Record<string, number>;
  missed_motifs: Record<string, number>;
  max_eval_cp: number;
  was_winning: boolean;
}

/** One game, as the stats page uses it. */
export interface StatsGame {
  gameId: string;
  sourceUrl: string | null;
  playedAt: string | null;
  timeClass: string;
  side: "w" | "b";
  result: "win" | "loss" | "draw";
  myRating: number | null;
  oppRating: number | null;
  opponent: string | null;
  accuracy: number | null;
  moves: number;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
  errorPhases: PhaseCounts;
  allowedHit: number;
  allowedMissed: number;
  myFound: number;
  myMissed: number;
  allowedMotifs: Record<string, number>;
  missedMotifs: Record<string, number>;
  maxEvalCp: number;
  wasWinning: boolean;
}

/**
 * All of the user's game stats, newest first. A few hundred small rows;
 * the page aggregates them so every filter is instant.
 */
export async function listGameStats(userId: string, limit = 1000): Promise<StatsGame[]> {
  const rows = await pgRows<StatsRow>(
    `SELECT game_id, source_url, played_at, time_class, side, result, my_rating, opp_rating, opponent,
            accuracy, moves, inaccuracies, mistakes, blunders, error_phases, allowed_hit, allowed_missed,
            my_found, my_missed, allowed_motifs, missed_motifs, max_eval_cp, was_winning
       FROM public.chess_game_stats
      WHERE user_id = $1
      ORDER BY played_at DESC NULLS LAST
      LIMIT $2`,
    [userId, limit],
  );
  return rows.map((r) => ({
    gameId: r.game_id,
    sourceUrl: r.source_url,
    playedAt: r.played_at ? new Date(r.played_at).toISOString() : null,
    timeClass: r.time_class,
    side: r.side,
    result: r.result,
    myRating: r.my_rating,
    oppRating: r.opp_rating,
    opponent: r.opponent,
    accuracy: r.accuracy == null ? null : Number(r.accuracy),
    moves: r.moves,
    inaccuracies: r.inaccuracies,
    mistakes: r.mistakes,
    blunders: r.blunders,
    errorPhases: { opening: 0, middlegame: 0, endgame: 0, ...(r.error_phases ?? {}) },
    allowedHit: r.allowed_hit,
    allowedMissed: r.allowed_missed,
    myFound: r.my_found,
    myMissed: r.my_missed,
    allowedMotifs: r.allowed_motifs ?? {},
    missedMotifs: r.missed_motifs ?? {},
    maxEvalCp: r.max_eval_cp,
    wasWinning: r.was_winning,
  }));
}
