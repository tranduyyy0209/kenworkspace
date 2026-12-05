-- Game statistics: one row per analysed game of the user (errors, blows
-- allowed / missed, accuracy), for the /chess/stats page.
-- Safe to run more than once.

create table if not exists public.chess_game_stats (
  user_id         uuid not null
    references public.auth_users(id) on delete cascade,
  game_id         text not null,
  source_url      text,
  played_at       timestamptz,
  time_class      text not null default 'other',
  side            text not null check (side in ('w', 'b')),
  result          text not null check (result in ('win', 'loss', 'draw')),
  my_rating       integer,
  opp_rating      integer,
  opponent        text,
  accuracy        real,
  moves           integer not null default 0,
  inaccuracies    integer not null default 0,
  mistakes        integer not null default 0,
  blunders        integer not null default 0,
  error_phases    jsonb not null default '{}'::jsonb,
  allowed_hit     integer not null default 0,
  allowed_missed  integer not null default 0,
  my_found        integer not null default 0,
  my_missed       integer not null default 0,
  allowed_motifs  jsonb not null default '{}'::jsonb,
  missed_motifs   jsonb not null default '{}'::jsonb,
  max_eval_cp     integer not null default 0,
  was_winning     boolean not null default false,
  updated_at      timestamptz not null default now(),
  primary key (user_id, game_id)
);

create index if not exists idx_chess_game_stats_played
  on public.chess_game_stats (user_id, played_at desc);

-- Accessed only through the server's pg pool; no client policies.
alter table public.chess_game_stats enable row level security;
