-- Diary mistakes (2026-12-24): wrong phrases from the user's own diary, retyped
-- in Mistake log until they are right twice. Safe to run again.

create table if not exists public.diary_mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  -- The wrong phrase in plain form (see normalizePhrase): one row per mistake.
  phrase_key text not null,
  wrote text not null,
  correct text not null,
  -- Other right ways to say it (also what the user marked "mine is right too").
  also_accept text[] not null default '{}',
  -- The diary sentence around it; holds `wrote` word for word.
  sentence text not null default '',
  tip text not null default '',
  -- feeling | verb | word_form | phrase | number | spelling
  kind text not null default 'phrase',
  diary_date date,
  -- Times it was found in the diary, and the last entry it was found in.
  seen_count integer not null default 1,
  last_seen_date date,
  -- Right answers in a row; 2 = done (mastered_at). Wrong → 0, back tomorrow.
  streak smallint not null default 0,
  attempts integer not null default 0,
  lapses integer not null default 0,
  due_at timestamptz not null default now(),
  last_at timestamptz,
  mastered_at timestamptz,
  -- "Not a mistake": kept, so the scan never adds it again.
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, phrase_key)
);

create index if not exists diary_mistakes_user_due_idx
  on public.diary_mistakes (user_id, due_at);

alter table public.diary_mistakes enable row level security;

-- Which diary entries the AI has read: each one is read once.
create table if not exists public.diary_mistake_scans (
  note_id uuid primary key references public.notes (id) on delete cascade,
  user_id uuid not null references public.auth_users (id) on delete cascade,
  -- running | done | error (tried again later, a few times)
  status text not null default 'running',
  attempts smallint not null default 1,
  scanned_at timestamptz not null default now()
);

create index if not exists diary_mistake_scans_user_idx
  on public.diary_mistake_scans (user_id);

alter table public.diary_mistake_scans enable row level security;

-- A nudge shown before answering: what is wrong and what was meant, never the answer.
alter table public.diary_mistakes
  add column if not exists hint text not null default '';
