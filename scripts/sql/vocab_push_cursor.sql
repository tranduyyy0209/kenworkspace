-- Per-user sequential offset for vocab web push reminders.
-- Advances only after a vocab bucket is successfully claimed (calendar_reminder_sent insert).
-- Run in Supabase SQL editor. API uses supabaseForUserData() (service role).

create table if not exists public.vocab_push_cursor (
  user_id uuid primary key references public.auth_users (id) on delete cascade,
  word_offset bigint not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists vocab_push_cursor_updated_at_idx
  on public.vocab_push_cursor (updated_at desc);
