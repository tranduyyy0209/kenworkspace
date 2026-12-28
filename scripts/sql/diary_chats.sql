-- Diary chat (2026-12-28): short English chats with the AI about a topic the
-- user picks. Their own words count toward the Diary daily task. Safe to run again.

create table if not exists public.diary_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  chat_date date not null,
  topic text not null,
  -- [{ role: "user" | "assistant", text, at }]
  messages jsonb not null default '[]',
  -- { count, fixes: [{ wrote, better, why }] }: `count` = messages it has read
  review jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists diary_chats_user_idx
  on public.diary_chats (user_id, created_at desc);

alter table public.diary_chats enable row level security;

-- Mistake log: how many messages of the chat it has read, and that reading's state
-- (running | done | error). A chat that goes on is read again from there.
alter table public.diary_chats
  add column if not exists scan_read integer not null default 0,
  add column if not exists scan_status text,
  add column if not exists scan_attempts smallint not null default 0,
  add column if not exists scan_at timestamptz;
