/**
 * "Already analysed" markers for Chess.com games synced into game puzzles.
 * Table: public.chess_synced_games (scripts/sql/chess_synced_games.sql).
 *
 * If the table has not been created yet, reads fall back to
 * chess_game_puzzles and writes are skipped, so nothing breaks before the
 * migration is run.
 */
import { pgRows } from "./db";

const UNDEFINED_TABLE = "42P01";
const UNDEFINED_COLUMN = "42703";

function isMissingTable(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  return code === UNDEFINED_TABLE || code === UNDEFINED_COLUMN;
}

/** Subset of `gameIds` this user has already synced. */
export async function filterSyncedGameIds(
  userId: string,
  gameIds: string[],
): Promise<string[]> {
  if (gameIds.length === 0) return [];
  try {
    const rows = await pgRows<{ game_id: string }>(
      `SELECT game_id FROM public.chess_synced_games
        WHERE user_id = $1 AND game_id = ANY($2::text[])
       UNION
       SELECT DISTINCT game_id FROM public.chess_game_puzzles
        WHERE user_id = $1 AND game_id = ANY($2::text[])`,
      [userId, gameIds],
    );
    return rows.map((r) => r.game_id);
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    console.warn("[chess_synced_games] table missing; run scripts/sql/chess_synced_games.sql");
    const rows = await pgRows<{ game_id: string }>(
      `SELECT DISTINCT game_id FROM public.chess_game_puzzles
        WHERE user_id = $1 AND game_id = ANY($2::text[])`,
      [userId, gameIds],
    );
    return rows.map((r) => r.game_id);
  }
}

export async function markGamesSynced(
  userId: string,
  games: { gameId: string; sourceUrl?: string | null; pgn?: string | null }[],
): Promise<void> {
  if (games.length === 0) return;
  try {
    // Insert new markers; fill in a missing PGN on existing ones.
    await pgRows(
      `INSERT INTO public.chess_synced_games (user_id, game_id, source_url, pgn)
       SELECT $1, g.game_id, g.source_url, g.pgn
         FROM unnest($2::text[], $3::text[], $4::text[]) AS g(game_id, source_url, pgn)
       ON CONFLICT (user_id, game_id) DO UPDATE
         SET pgn = COALESCE(public.chess_synced_games.pgn, EXCLUDED.pgn)`,
      [
        userId,
        games.map((g) => g.gameId),
        games.map((g) => g.sourceUrl ?? null),
        games.map((g) => g.pgn ?? null),
      ],
    );
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    console.warn("[chess_synced_games] table/column missing; run scripts/sql/chess_synced_games.sql");
  }
}

/** Stored PGN of a synced game, or null if unknown. */
export async function getSyncedGamePgn(
  userId: string,
  gameId: string,
): Promise<string | null> {
  try {
    const rows = await pgRows<{ pgn: string | null }>(
      `SELECT pgn FROM public.chess_synced_games WHERE user_id = $1 AND game_id = $2`,
      [userId, gameId],
    );
    return rows[0]?.pgn ?? null;
  } catch (e) {
    if (!isMissingTable(e)) throw e;
    return null;
  }
}
