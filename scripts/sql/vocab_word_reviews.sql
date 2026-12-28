-- Check words (2026-12-28): when each word comes back. A word that went wrong
-- returns in 2 days, a right one after 3 days, 1 week, 3 weeks, then every 2 months.
-- Safe to run again.

create table if not exists public.vocab_word_reviews (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  word_key text not null,
  -- Right answers in a row
  step integer not null default 0,
  -- A sentence went wrong since the last pass
  failed boolean not null default false,
  due_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (user_id, word_key)
);

alter table public.vocab_word_reviews enable row level security;
