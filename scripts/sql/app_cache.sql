-- Slow lists kept between server starts (2026-12-27), e.g. the translated news headlines.
-- Only the server reads it. Safe to run again.
create table if not exists public.app_cache (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_cache enable row level security;
