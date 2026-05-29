-- Vocabulary push gate: one pending word per user until they pass sentence check in-app.
-- Also extends vocab_push_cursor with next_send_at (15 min after pass, quiet-hour aware).
-- Run in Supabase SQL editor. API uses service role via supabaseForUserData().

alter table public.vocab_push_cursor
  add column if not exists next_send_at timestamptz;

create index if not exists vocab_push_cursor_next_send_at_idx
  on public.vocab_push_cursor (next_send_at);

create table if not exists public.vocab_push_gate (
  user_id uuid primary key references public.auth_users (id) on delete cascade,
  word_key text not null,
  flashcard_id uuid null,
  word text not null,
  definition text not null default '',
  example text not null default '',
  part_of_speech text null,
  ipa text null,
  source text not null default 'flashcard' check (source in ('flashcard', 'ielts')),
  retry_sent boolean not null default false,
  first_pushed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists vocab_push_gate_first_pushed_at_idx
  on public.vocab_push_gate (first_pushed_at);
