-- Bank table metadata on shared card pool (display name + used flag).
-- Run once in Supabase SQL editor after dolphin_card_pool.sql.

ALTER TABLE public.dolphin_card_pool
  ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_used boolean NOT NULL DEFAULT false;
