-- IELTS mistake log ("Sổ lỗi"): mistakes, redo schedule and paraphrase review cards.
-- Run once in the Supabase SQL editor (after `auth_users` exists). Safe to re-run.
-- The API uses the service role client; RLS blocks direct anon access.

create table if not exists public.ielts_mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  skill text not null check (skill in ('reading', 'listening', 'writing', 'speaking')),
  -- e.g. cambridge-13 / test-1. Null when the test is unknown.
  set_id text,
  test_id text,
  part smallint check (part between 1 and 4),
  question_numbers smallint[] not null default '{}',
  -- One of the 8 rules, or paraphrase / vocab / other (see lib/ielts-mistakes/rules.ts).
  category text not null default 'other',
  -- What went wrong (free text, e.g. the old "Ghi chú" column).
  note text not null default '',
  -- "Lần sau mình sẽ làm gì khác?"
  fix text not null default '',
  -- What the user answered when it was logged (optional).
  user_answer text not null default '',
  -- A word to drill for spelling / plural mistakes (e.g. "bones").
  target_word text not null default '',
  -- Redo schedule: stage 0 → +1 day, 1 → +7 days, 2 → +30 days, 3 = done.
  -- redo_due_at is null when the question cannot be redone in the app.
  redo_stage smallint not null default 0 check (redo_stage between 0 and 3),
  redo_due_at timestamptz,
  redo_attempts integer not null default 0,
  redo_last_correct boolean,
  redo_last_at timestamptz,
  source text not null default 'manual' check (source in ('manual', 'import', 'review')),
  -- Set for imported rows so re-importing the same file adds nothing twice.
  import_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ielts_mistakes_user_import_key_idx
  on public.ielts_mistakes (user_id, import_key);

create index if not exists ielts_mistakes_user_created_idx
  on public.ielts_mistakes (user_id, created_at desc);

create index if not exists ielts_mistakes_user_redo_due_idx
  on public.ielts_mistakes (user_id, redo_due_at)
  where redo_due_at is not null;

alter table public.ielts_mistakes enable row level security;

comment on table public.ielts_mistakes is
  'IELTS mistake log per Ken auth user: rule tag, fix, and spaced redo of the wrong question.';


create table if not exists public.ielts_paraphrase_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  mistake_id uuid references public.ielts_mistakes (id) on delete set null,
  front text not null,
  back text not null default '',
  -- Where it came from, e.g. "Cam 18 · Test 2 · Reading Q4".
  context text not null default '',
  -- Leitner box 0–5; due_at is when the card is next shown.
  box smallint not null default 0 check (box between 0 and 5),
  due_at timestamptz not null default now(),
  reviews integer not null default 0,
  lapses integer not null default 0,
  last_reviewed_at timestamptz,
  import_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists ielts_paraphrase_cards_user_import_key_idx
  on public.ielts_paraphrase_cards (user_id, import_key);

create index if not exists ielts_paraphrase_cards_user_due_idx
  on public.ielts_paraphrase_cards (user_id, due_at);

alter table public.ielts_paraphrase_cards enable row level security;

comment on table public.ielts_paraphrase_cards is
  'Paraphrase / vocabulary pairs from IELTS mistakes, reviewed with a simple Leitner schedule.';


-- 2026-12-16: cards tidied by AI as "question wording → passage wording".
alter table public.ielts_paraphrase_cards
  add column if not exists meaning text not null default '',
  add column if not exists refined_at timestamptz;
