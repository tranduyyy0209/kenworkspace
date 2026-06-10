  -- Dolphin: shared card pool (all Preply tool accounts see the same bank).
  -- Line format: card_number|expiry_date|cvv

  create table if not exists public.dolphin_card_pool (
    line text not null,
    created_at timestamptz not null default now(),
    primary key (line)
  );

  create index if not exists dolphin_card_pool_created_idx
    on public.dolphin_card_pool (created_at desc);

  alter table public.dolphin_card_pool enable row level security;

  -- API routes use supabaseForUserData() (service role when configured).
