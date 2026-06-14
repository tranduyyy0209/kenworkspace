-- Aggregate flashcard counts per set (run once in Supabase SQL editor).
CREATE OR REPLACE FUNCTION public.flashcard_set_card_counts(p_user_id uuid)
RETURNS TABLE (
  set_id uuid,
  card_count bigint,
  active_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.set_id,
    COUNT(*)::bigint AS card_count,
    COUNT(*) FILTER (WHERE c.is_active IS TRUE)::bigint AS active_count
  FROM flashcard_cards c
  WHERE c.user_id = p_user_id
  GROUP BY c.set_id;
$$;

GRANT EXECUTE ON FUNCTION public.flashcard_set_card_counts(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.flashcard_set_card_counts(uuid) TO service_role;
