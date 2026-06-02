-- One draft row per auth user (Bulk Create form).
-- Run this in Supabase SQL editor.

create table if not exists public.dolphin_bulk_create_drafts (
  user_id uuid primary key references public.auth_users(id) on delete cascade,
  draft jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists dolphin_bulk_create_drafts_updated_at_idx
  on public.dolphin_bulk_create_drafts (updated_at desc);

