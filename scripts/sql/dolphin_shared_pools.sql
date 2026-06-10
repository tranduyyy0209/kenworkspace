-- Merge per-user Dolphin pools into one shared workspace pool (all accounts see the same bank).
-- Run once in Supabase SQL editor after dolphin_notes_mail_pool.sql / dolphin_card_pool.sql.

-- Mail pool: keep one row per (provider, line)
DELETE FROM public.dolphin_notes_mail_pool a
USING public.dolphin_notes_mail_pool b
WHERE a.ctid < b.ctid
  AND a.provider = b.provider
  AND a.line = b.line;

ALTER TABLE public.dolphin_notes_mail_pool
  DROP CONSTRAINT IF EXISTS dolphin_notes_mail_pool_user_id_fkey;

ALTER TABLE public.dolphin_notes_mail_pool
  DROP CONSTRAINT IF EXISTS dolphin_notes_mail_pool_pkey;

ALTER TABLE public.dolphin_notes_mail_pool
  DROP COLUMN IF EXISTS user_id;

ALTER TABLE public.dolphin_notes_mail_pool
  ADD PRIMARY KEY (provider, line);

DROP INDEX IF EXISTS dolphin_notes_mail_pool_user_provider_created_idx;
CREATE INDEX IF NOT EXISTS dolphin_notes_mail_pool_provider_created_idx
  ON public.dolphin_notes_mail_pool (provider, created_at DESC);

-- Card pool: keep one row per line
DELETE FROM public.dolphin_card_pool a
USING public.dolphin_card_pool b
WHERE a.ctid < b.ctid AND a.line = b.line;

ALTER TABLE public.dolphin_card_pool
  DROP CONSTRAINT IF EXISTS dolphin_card_pool_user_id_fkey;

ALTER TABLE public.dolphin_card_pool
  DROP CONSTRAINT IF EXISTS dolphin_card_pool_pkey;

ALTER TABLE public.dolphin_card_pool
  DROP COLUMN IF EXISTS user_id;

ALTER TABLE public.dolphin_card_pool
  ADD PRIMARY KEY (line);

DROP INDEX IF EXISTS dolphin_card_pool_user_created_idx;
CREATE INDEX IF NOT EXISTS dolphin_card_pool_created_idx
  ON public.dolphin_card_pool (created_at DESC);
