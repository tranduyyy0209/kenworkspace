/**
 * Storage for "Tactics from my games" (public.chess_game_tactics,
 * scripts/sql/chess_game_tactics.sql). Rows are shaped like a game puzzle
 * so the existing solve screen can play them; the `gt_` id prefix is what
 * route handlers branch on.
 *
 * Unlike Mistake Puzzles, a tactic stays after it is solved (a library,
 * not a queue): solving only stamps `solved_at`.
 */
import type { GamePuzzleAsLibrary } from "@/lib/chess/puzzles-api/game-puzzles-repo";
import { pgOne, pgRows, pgTx } from "@/lib/chess/puzzles-api/db";
import type { ExtractedTactic } from "./extract";
import { fenBeforePrevMove, gamePgnSql } from "@/lib/chess/puzzles-api/prev-fen";

const UNDEFINED_TABLE = "42P01";
const UNDEFINED_COLUMN = "42703";

/** The migration has not been run yet. */
export function isTacticsTableMissing(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === UNDEFINED_TABLE || code === UNDEFINED_COLUMN;
}

interface TacticRow {
  id: string;
  game_id: string;
  ply: number;
  fullmove: number;
  side: "w" | "b";
  owner: "me" | "opp";
  found: boolean;
  fen: string;
  solution_moves: string;
  played_uci: string | null;
  played_san: string | null;
  prev_uci: string | null;
  prev_san: string | null;
  eval_cp: number | null;
  mate_in: number | null;
  gap_cp: number;
  themes: string;
  source_url: string | null;
  white_name: string | null;
  black_name: string | null;
  attempts: number;
  solved_at: Date | null;
  est_rating: number | null;
  game_pgn?: string | null;
}

const COLS =
  "id, game_id, ply, fullmove, side, owner, found, fen, solution_moves, played_uci, " +
  "played_san, prev_uci, prev_san, eval_cp, mate_in, gap_cp, themes, source_url, " +
  "white_name, black_name, attempts, solved_at, est_rating, " +
  gamePgnSql("chess_game_tactics");

export interface GameTacticAsLibrary extends GamePuzzleAsLibrary {
  kind: "tactic";
  owner: "me" | "opp";
  found: boolean;
  playedSan: string | null;
  mateIn: number | null;
  attempts: number;
  solved: boolean;
  estRating: number | null;
}

function rowToPuzzle(r: TacticRow): GameTacticAsLibrary {
  const pv = r.solution_moves.split(" ").filter(Boolean);
  return {
    id: r.id,
    fen: r.fen,
    moves: ["", ...pv],
    rating: r.est_rating ?? r.gap_cp,
    themes: r.themes.split(" ").filter(Boolean),
    level: (r.est_rating ?? 1500) < 1500 ? "intermediate" : "hard",
    source: "game",
    kind: "tactic",
    owner: r.owner,
    found: r.found,
    playedSan: r.played_san,
    mateIn: r.mate_in,
    attempts: r.attempts,
    solved: r.solved_at != null,
    estRating: r.est_rating,
    everSolved: r.solved_at != null,
    prevUci: r.prev_uci,
    prevSan: r.prev_san,
    prevFen: r.prev_uci ? fenBeforePrevMove(r.game_pgn, r.ply, r.fen) : null,
    swingCp: r.gap_cp,
    classification: "mistake",
    sourceUrl: r.source_url,
    gameId: r.game_id,
    fullmove: r.fullmove,
    whiteName: r.white_name,
    blackName: r.black_name,
    playedUci: r.played_uci,
    evalBeforeCp: null,
    evalAfterCp: null,
    openings: [],
  } as GameTacticAsLibrary;
}

export async function getTacticById(userId: string, id: string): Promise<GameTacticAsLibrary | null> {
  const row = await pgOne<TacticRow>(
    `SELECT ${COLS} FROM public.chess_game_tactics WHERE id = $1 AND user_id = $2`,
    [id, userId],
  );
  return row ? rowToPuzzle(row) : null;
}

interface TacticQuery {
  themes: string[];
  /** Lowest estimated rating shown; null = any. */
  minRating: number | null;
  owner: "me" | "opp" | null;
  status: "unsolved" | "solved" | "all";
  sort: "newest" | "random" | "hardest";
  limit: number;
  offset: number;
}

function filterSql(q: Pick<TacticQuery, "owner" | "status" | "minRating">, params: unknown[]): string[] {
  const where = ["user_id = $1", "NOT hidden"];
  if (q.minRating != null) {
    params.push(q.minRating);
    where.push(`est_rating >= $${params.length}`);
  }
  if (q.owner) {
    params.push(q.owner);
    where.push(`owner = $${params.length}`);
  }
  if (q.status === "unsolved") where.push("solved_at IS NULL");
  if (q.status === "solved") where.push("solved_at IS NOT NULL");
  return where;
}

export async function listTactics(
  userId: string,
  q: TacticQuery,
): Promise<{
  items: GameTacticAsLibrary[];
  total: number;
  counts: Record<string, number>;
  all: number;
  /** Solved / total for the owner filter, regardless of status. */
  progress: { solved: number; total: number };
}> {
  const params: unknown[] = [userId];
  const base = filterSql(q, params);

  const where = [...base];
  const listParams = [...params];
  for (const t of q.themes) {
    listParams.push(`% ${t} %`);
    where.push(`(' ' || themes || ' ') LIKE $${listParams.length}`);
  }
  const whereSql = where.join(" AND ");
  const totalParams = [...listParams];
  const orderBy =
    q.sort === "random" ? "random()" : q.sort === "hardest" ? "est_rating DESC NULLS LAST, id" : "created_at DESC, ply DESC";
  listParams.push(q.limit, q.offset);
  const progParams: unknown[] = [userId];
  const progWhere = filterSql({ owner: q.owner, status: "all", minRating: q.minRating }, progParams);
  type Count = { n: string | number };
  const countSql = (cond: string) => `SELECT COUNT(*) AS n FROM public.chess_game_tactics WHERE ${cond}`;

  const [rows, facetRows, prog, allRow, totalRow] = await Promise.all([
    pgRows<TacticRow>(
      `SELECT ${COLS} FROM public.chess_game_tactics WHERE ${whereSql}
        ORDER BY ${orderBy} LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams,
    ),
    // Per-label counts ignore the label filter itself, like a facet sidebar.
    pgRows<{ t: string; n: string | number }>(
      `SELECT t, COUNT(*) AS n
         FROM public.chess_game_tactics, unnest(string_to_array(themes, ' ')) AS t
        WHERE ${base.join(" AND ")}
        GROUP BY t`,
      params,
    ),
    pgOne<{ total: string | number; solved: string | number }>(
      `SELECT COUNT(*) AS total, COUNT(solved_at) AS solved
         FROM public.chess_game_tactics WHERE ${progWhere.join(" AND ")}`,
      progParams,
    ),
    pgOne<Count>(countSql(base.join(" AND ")), params),
    q.themes.length ? pgOne<Count>(countSql(whereSql), totalParams) : null,
  ]);

  const counts: Record<string, number> = {};
  for (const r of facetRows) if (r.t) counts[r.t] = Number(r.n);
  return {
    items: rows.map(rowToPuzzle),
    // No label chosen: the same count as `all`.
    total: Number((q.themes.length ? totalRow : allRow)?.n ?? 0),
    counts,
    all: Number(allRow?.n ?? 0),
    progress: { solved: Number(prog?.solved ?? 0), total: Number(prog?.total ?? 0) },
  };
}

export async function persistTactics(
  userId: string,
  input: {
    sourceUrl: string | null;
    whiteName: string | null;
    blackName: string | null;
    tactics: ExtractedTactic[];
  },
): Promise<{ inserted: number; updated: number }> {
  if (input.tactics.length === 0) return { inserted: 0, updated: 0 };
  return pgTx(async (client) => {
    let inserted = 0;
    for (const t of input.tactics) {
      // Re-analysis refreshes the line and labels but keeps solve progress.
      const r = await client.query<{ inserted: boolean }>(
        `INSERT INTO public.chess_game_tactics
           (id, user_id, game_id, ply, fullmove, side, owner, found, fen, solution_moves,
            played_uci, played_san, prev_uci, prev_san, eval_cp, mate_in, gap_cp, themes,
            source_url, white_name, black_name, est_rating)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)
         ON CONFLICT (id) DO UPDATE SET
           owner = EXCLUDED.owner, found = EXCLUDED.found, fen = EXCLUDED.fen,
           solution_moves = EXCLUDED.solution_moves, eval_cp = EXCLUDED.eval_cp,
           mate_in = EXCLUDED.mate_in, gap_cp = EXCLUDED.gap_cp, themes = EXCLUDED.themes,
           est_rating = EXCLUDED.est_rating
         RETURNING (xmax = 0) AS inserted`,
        [
          t.id, userId, t.gameId, t.ply, t.fullmove, t.side, t.owner, t.found, t.fen,
          t.solutionMoves.join(" "), t.playedUci, t.playedSan, t.prevUci, t.prevSan,
          t.evalCp, t.mateIn, t.gapCp, t.themes.join(" "),
          input.sourceUrl, input.whiteName, input.blackName, t.estRating,
        ],
      );
      if (r.rows[0]?.inserted) inserted++;
    }
    return { inserted, updated: input.tactics.length - inserted };
  });
}

export async function recordTacticAttempt(
  userId: string,
  id: string,
  solved: boolean,
): Promise<boolean> {
  const row = await pgOne<{ id: string }>(
    `UPDATE public.chess_game_tactics
        SET attempts = attempts + 1,
            last_attempt_at = now(),
            solved_at = CASE WHEN $3 THEN COALESCE(solved_at, now()) ELSE solved_at END
      WHERE id = $1 AND user_id = $2
      RETURNING id`,
    [id, userId, solved],
  );
  return Boolean(row);
}

/** Subset of `gameIds` whose tactics were already extracted. */
export async function filterTacticsSyncedGameIds(userId: string, gameIds: string[]): Promise<string[]> {
  if (gameIds.length === 0) return [];
  const rows = await pgRows<{ game_id: string }>(
    `SELECT game_id FROM public.chess_synced_games
      WHERE user_id = $1 AND game_id = ANY($2::text[]) AND tactics_at IS NOT NULL`,
    [userId, gameIds],
  );
  return rows.map((r) => r.game_id);
}

export async function markTacticsSynced(
  userId: string,
  game: { gameId: string; sourceUrl: string | null; pgn: string },
): Promise<void> {
  await pgRows(
    `INSERT INTO public.chess_synced_games (user_id, game_id, source_url, pgn, tactics_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (user_id, game_id) DO UPDATE
       SET tactics_at = now(),
           pgn = COALESCE(public.chess_synced_games.pgn, EXCLUDED.pgn)`,
    [userId, game.gameId, game.sourceUrl, game.pgn],
  );
}
