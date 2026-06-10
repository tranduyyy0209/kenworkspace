-- Dolphin: shared mail credential pool (all Preply tool accounts see the same bank).
-- Stores Gmail/Outlook lines for Random draw + consume.

create table if not exists public.dolphin_notes_mail_pool (
  provider text not null check (provider in ('gmail', 'hotmail')),
  line text not null,
  created_at timestamptz not null default now(),
  primary key (provider, line)
);

create index if not exists dolphin_notes_mail_pool_provider_created_idx
  on public.dolphin_notes_mail_pool (provider, created_at desc);

alter table public.dolphin_notes_mail_pool enable row level security;

-- API routes use supabaseForUserData() (service role when configured).
