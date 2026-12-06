-- "Tactics from my games": winning blows found in the user's own games,
-- for both sides, labelled by motif (fork, pin, mate in 2, …).
-- Separate from chess_game_puzzles (Mistake Puzzles). Safe to run more than once.

create table if not exists public.chess_game_tactics (
  id             text primary key,          -- gt_<gameId12>_<ply>
  user_id        uuid not null
    references public.auth_users(id) on delete cascade,
  game_id        text not null,
  ply            integer not null,
  fullmove       integer not null,
  side           text not null check (side in ('w', 'b')),
  owner          text not null check (owner in ('me', 'opp')),
  found          boolean not null default false,
  fen            text not null,
  solution_moves text not null,
  played_uci     text,
  played_san     text,
  prev_uci       text,
  prev_san       text,
  eval_cp        integer,
  mate_in        smallint,
  gap_cp         integer not null default 0,
  themes         text not null default '',
  source_url     text,
  white_name     text,
  black_name     text,
  attempts       integer not null default 0,
  solved_at      timestamptz,
  last_attempt_at timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists idx_chess_game_tactics_user
  on public.chess_game_tactics (user_id, created_at desc);

-- Accessed only through the server's pg pool; no client policies.
alter table public.chess_game_tactics enable row level security;

-- Games whose tactics were extracted (games analysed before this feature
-- need one more pass).
alter table public.chess_synced_games add column if not exists tactics_at timestamptz;

-- Estimated puzzle rating (lib/chess/tactics/rating.ts) and a flag for
-- blows too easy to train (a free piece, mate in one). Hidden rows are kept
-- so a re-analysis does not bring them back as new.
alter table public.chess_game_tactics add column if not exists est_rating integer;
alter table public.chess_game_tactics add column if not exists hidden boolean not null default false;
