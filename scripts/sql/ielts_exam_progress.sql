-- IELTS Reading + Listening progress (one row per user per test; no attempt history).
-- Run once in Supabase SQL Editor after `auth_users` exists.
-- App APIs use service role; RLS enabled (no policies → direct anon blocked).

-- ─── Reading (3 parts, bitmask 0–7) ───────────────────────────────────────────

create table if not exists public.reading_progress (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  set_id text not null,
  test_id text not null,
  answers jsonb not null default '{}'::jsonb,
  current_part smallint not null default 1 check (current_part between 1 and 3),
  parts_completed smallint not null default 0 check (parts_completed between 0 and 7),
  submitted_at timestamptz,
  correct_count integer,
  total_count integer,
  band numeric(3, 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, set_id, test_id)
);

create index if not exists reading_progress_user_updated_idx
  on public.reading_progress (user_id, updated_at desc);

comment on table public.reading_progress is
  'Latest IELTS Reading state per test; upsert overwrites previous attempt.';

comment on column public.reading_progress.parts_completed is
  'Bitmask: bit0=part1 (Q1–13), bit1=part2 (Q14–26), bit2=part3 (Q27–40).';

alter table public.reading_progress enable row level security;

-- ─── Listening (4 parts, bitmask 0–15) ────────────────────────────────────────

create table if not exists public.listening_progress (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  set_id text not null,
  test_id text not null,
  answers jsonb not null default '{}'::jsonb,
  current_part smallint not null default 1 check (current_part between 1 and 4),
  parts_completed smallint not null default 0 check (parts_completed between 0 and 15),
  submitted_at timestamptz,
  correct_count integer,
  total_count integer,
  band numeric(3, 1),
  updated_at timestamptz not null default now(),
  primary key (user_id, set_id, test_id)
);

create index if not exists listening_progress_user_updated_idx
  on public.listening_progress (user_id, updated_at desc);

comment on table public.listening_progress is
  'Latest IELTS Listening state per test; upsert overwrites previous attempt.';

comment on column public.listening_progress.parts_completed is
  'Bitmask: bit0–3 = parts 1–4 (Q1–10 … Q31–40), including choose-two pairs.';

alter table public.listening_progress enable row level security;

-- ─── Optional cleanup (old listening history table) ───────────────────────────
-- If you created `listening_history` earlier, the app no longer writes to it.
-- Safe to drop when you do not need old rows:
--
--   drop table if exists public.listening_history;

-- ─── Writing (Task 1 + Task 2 HTML per test) ─────────────────────────────────

create table if not exists public.writing_progress (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  set_id text not null,
  test_id text not null,
  task1_html text not null default '',
  task2_html text not null default '',
  tasks_completed smallint not null default 0 check (tasks_completed between 0 and 3),
  highlights jsonb not null default '[]'::jsonb,
  is_public boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, set_id, test_id)
);

create index if not exists writing_progress_user_updated_idx
  on public.writing_progress (user_id, updated_at desc);

comment on table public.writing_progress is
  'Latest IELTS Writing drafts per user per test (Task 1/2 rich text + highlights).';

comment on column public.writing_progress.tasks_completed is
  'Bitmask: bit0=Task 1 ≥150 words, bit1=Task 2 ≥250 words.';

comment on column public.writing_progress.is_public is
  'When true, any logged-in user can read this draft via /api/writing/public.';

alter table public.writing_progress enable row level security;

-- If the table already exists without tasks_completed:
alter table public.writing_progress
  add column if not exists tasks_completed smallint not null default 0;

alter table public.writing_progress
  drop constraint if exists writing_progress_tasks_completed_check;

alter table public.writing_progress
  add constraint writing_progress_tasks_completed_check
  check (tasks_completed between 0 and 3);

alter table public.writing_progress
  add column if not exists is_public boolean not null default true;

create index if not exists writing_progress_public_updated_idx
  on public.writing_progress (updated_at desc)
  where is_public = true;
