/**
 * Position before the move that led to a game puzzle, rebuilt from the
 * game's PGN (stored in chess_synced_games), so the solve screen can play
 * that move in as context, like a Lichess puzzle's opening move.
 */
import { Chess } from "chess.js";

const key = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

/** `ply` = index of the move played FROM the puzzle position (1-based). */
export function fenBeforePrevMove(pgn: string | null | undefined, ply: number, puzzleFen: string): string | null {
  if (!pgn || ply < 2) return null;
  try {
    const game = new Chess();
    game.loadPgn(pgn);
    const prev = game.history({ verbose: true })[ply - 2];
    // Only trust it when it lands exactly on the puzzle position.
    if (!prev || key(prev.after) !== key(puzzleFen)) return null;
    return prev.before;
  } catch {
    return null;
  }
}

/** SQL expression for the stored PGN of a puzzle row's game. */
export function gamePgnSql(table: string): string {
  return `(SELECT s.pgn FROM public.chess_synced_games s
            WHERE s.user_id = ${table}.user_id AND s.game_id = ${table}.game_id) AS game_pgn`;
}
