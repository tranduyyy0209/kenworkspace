-- IELTS progress checklist: one row per (test, skill, part) the user ticked or scored.
-- Part 0 holds a note for the whole test + skill (e.g. "k", "difficult").
-- Run once in the Supabase SQL editor (after `auth_users` exists). Safe to re-run.
-- The API uses the service role client; RLS blocks direct anon access.

create table if not exists public.ielts_test_checklist (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  -- e.g. cambridge-13 / test-1
  set_id text not null,
  test_id text not null,
  skill text not null check (skill in ('reading', 'listening', 'writing', 'speaking')),
  -- Reading 1–3, Listening 1–4, Writing 1–2 (tasks), Speaking 1–3. 0 = note for the whole test.
  part smallint not null check (part between 0 and 4),
  done boolean not null default false,
  -- Reading / Listening: correct answers in this part.
  correct smallint check (correct between 0 and 40),
  -- Writing / Speaking: band for this task / part.
  band numeric(2, 1) check (band between 0 and 9),
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (user_id, set_id, test_id, skill, part)
);

alter table public.ielts_test_checklist enable row level security;
