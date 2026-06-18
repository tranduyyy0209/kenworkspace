-- Separate Book 1 / Book 2 used flags on shared card pool.
-- Run once in Supabase SQL editor after dolphin_card_pool_bank_meta.sql.

ALTER TABLE public.dolphin_card_pool
  ADD COLUMN IF NOT EXISTS is_used_book_1 boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_used_book_2 boolean NOT NULL DEFAULT false;

-- Copy legacy single flag into both columns (rows that were "Used" stay Used for both).
UPDATE public.dolphin_card_pool
SET
  is_used_book_1 = COALESCE(is_used, false),
  is_used_book_2 = COALESCE(is_used, false)
WHERE COALESCE(is_used, false) = true
  AND (is_used_book_1 = false AND is_used_book_2 = false);
