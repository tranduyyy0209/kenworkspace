-- Dolphin bulk-create: card pool (server-side storage).
-- Stores credit/debit card lines (card_number|expiry_date|cvv) for checkout automation.

create table if not exists public.dolphin_card_pool (
  user_id     uuid        not null references public.auth_users (id) on delete cascade,
  line        text        not null,           -- format: card_number|expiry_date|cvv
  created_at  timestamptz not null default now(),
  primary key (user_id, line)
);

create index if not exists dolphin_card_pool_user_created_idx
  on public.dolphin_card_pool (user_id, created_at desc);

alter table public.dolphin_card_pool enable row level security;

-- Service-role is used by API routes (same pattern as dolphin_notes_mail_pool).
