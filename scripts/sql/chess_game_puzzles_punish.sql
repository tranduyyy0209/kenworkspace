-- "Punish" Mistake Puzzles: remember the opponent's move that led to the
-- puzzle position, so the solve screen can show what they just did wrong.
-- Safe to run more than once.
alter table public.chess_game_puzzles add column if not exists prev_uci text;
alter table public.chess_game_puzzles add column if not exists prev_san text;
