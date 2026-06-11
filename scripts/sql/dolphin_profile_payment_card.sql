-- Payment card bound to a Dolphin buff profile (Book lesson 1).
-- Line format: card_number|expiry_date|cvv

create table if not exists public.dolphin_profile_payment_card (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  profile_id text not null,
  profile_name text,
  card_number text not null,
  card_expiry_date text not null,
  card_cvv text not null,
  card_line text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, profile_id)
);

create index if not exists dolphin_profile_payment_card_user_updated_idx
  on public.dolphin_profile_payment_card (user_id, updated_at desc);

alter table public.dolphin_profile_payment_card enable row level security;

-- API routes use supabaseForUserData() (service role when configured).
