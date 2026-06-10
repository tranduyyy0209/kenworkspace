-- Mail creds saved after Mail login (Gmail / smail1s), keyed by Dolphin profile id.
-- Preply login reads this when Dolphin Notes / Local API are unavailable.

create table if not exists public.dolphin_profile_mail_creds (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  profile_id text not null,
  profile_name text,
  provider text not null check (provider in ('gmail', 'hotmail')),
  email text not null,
  password text not null,
  mail_reader_line text not null,
  gmail_verification_mode text check (
    gmail_verification_mode in ('totp', 'recovery_email')
  ),
  totp_secret text not null default '',
  recovery_email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, profile_id)
);

create index if not exists dolphin_profile_mail_creds_user_updated_idx
  on public.dolphin_profile_mail_creds (user_id, updated_at desc);

alter table public.dolphin_profile_mail_creds enable row level security;

-- API routes use service role (same pattern as dolphin_notes_mail_pool).
