-- Track which Dolphin profile a bank card was used with.
-- Run once in Supabase SQL editor after dolphin_card_pool_bank_meta.sql.

ALTER TABLE public.dolphin_card_pool
  ADD COLUMN IF NOT EXISTS used_profile_id text,
  ADD COLUMN IF NOT EXISTS used_profile_name text;

CREATE INDEX IF NOT EXISTS dolphin_card_pool_used_profile_idx
  ON public.dolphin_card_pool (used_profile_id)
  WHERE used_profile_id IS NOT NULL;
