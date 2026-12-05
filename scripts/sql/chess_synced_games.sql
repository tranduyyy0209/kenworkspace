-- Games already analysed by "Load new games" (From my games).
-- Server-side so the "already synced" marker survives a new browser /
-- another machine; previously it lived only in localStorage.
-- game_id = first 12 hex chars of sha256(pgn), same as chess_game_puzzles.game_id.

create table if not exists public.chess_synced_games (
  user_id    uuid not null
    references public.auth_users(id) on delete cascade,
  game_id    text not null,
  source_url text,
  synced_at  timestamptz not null default now(),
  primary key (user_id, game_id)
);

-- Full game PGN, so a game puzzle can show the whole game instantly.
alter table public.chess_synced_games add column if not exists pgn text;

-- Accessed only through the server's pg pool; no client policies.
alter table public.chess_synced_games enable row level security;

-- Backfill: every game that still has puzzles in the queue counts as synced.
insert into public.chess_synced_games (user_id, game_id, source_url)
select distinct on (user_id, game_id) user_id, game_id, source_url
  from public.chess_game_puzzles
 order by user_id, game_id, created_at
on conflict do nothing;
