-- Stable row order for bank card table (editing name/status must not reorder).
-- Run once in Supabase SQL editor after dolphin_card_pool_profile.sql.

ALTER TABLE public.dolphin_card_pool
  ADD COLUMN IF NOT EXISTS sort_order integer;

WITH numbered AS (
  SELECT line,
         row_number() OVER (ORDER BY created_at ASC, line ASC) AS rn
  FROM public.dolphin_card_pool
)
UPDATE public.dolphin_card_pool AS d
SET sort_order = numbered.rn
FROM numbered
WHERE d.line = numbered.line
  AND (d.sort_order IS NULL OR d.sort_order = 0);

CREATE INDEX IF NOT EXISTS dolphin_card_pool_sort_order_idx
  ON public.dolphin_card_pool (sort_order ASC);
