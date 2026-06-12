-- Merge per-user profile payment cards into one shared workspace (all Preply accounts).
-- Run once in Supabase SQL editor after dolphin_profile_payment_card.sql.

-- Keep one row per profile_id (newest updated_at wins).
DELETE FROM public.dolphin_profile_payment_card a
USING public.dolphin_profile_payment_card b
WHERE a.profile_id = b.profile_id
  AND a.updated_at < b.updated_at;

DELETE FROM public.dolphin_profile_payment_card a
USING public.dolphin_profile_payment_card b
WHERE a.profile_id = b.profile_id
  AND a.ctid < b.ctid;

ALTER TABLE public.dolphin_profile_payment_card
  DROP CONSTRAINT IF EXISTS dolphin_profile_payment_card_user_id_fkey;

ALTER TABLE public.dolphin_profile_payment_card
  DROP CONSTRAINT IF EXISTS dolphin_profile_payment_card_pkey;

ALTER TABLE public.dolphin_profile_payment_card
  DROP COLUMN IF EXISTS user_id;

ALTER TABLE public.dolphin_profile_payment_card
  ADD PRIMARY KEY (profile_id);

DROP INDEX IF EXISTS dolphin_profile_payment_card_user_updated_idx;
CREATE INDEX IF NOT EXISTS dolphin_profile_payment_card_updated_idx
  ON public.dolphin_profile_payment_card (updated_at DESC);
