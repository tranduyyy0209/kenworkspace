-- Dolphin bulk-create: notes mail pool (server-side storage).
-- Stores Gmail/Outlook credential lines so UI can "draw random" and consume them.

create table if not exists public.dolphin_notes_mail_pool (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  provider text not null check (provider in ('gmail', 'hotmail')),
  line text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, provider, line)
);

create index if not exists dolphin_notes_mail_pool_user_provider_created_idx
  on public.dolphin_notes_mail_pool (user_id, provider, created_at desc);

alter table public.dolphin_notes_mail_pool enable row level security;

-- Service-role is used by API routes; if you later want users to access via RLS:
-- create policy ... (omitted for now).

