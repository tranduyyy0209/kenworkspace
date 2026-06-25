-- Add part column to distinguish full-test vs per-part history.
-- NULL = full test, 1-4 = specific part practice.
-- Also cleans up zero-score records (submit-to-see-answers).
-- Run once in Supabase SQL Editor.

alter table public.listening_history
  add column if not exists part smallint;

-- Remove 0/40 entries that were submit-to-see-answers, not real attempts.
delete from public.listening_history
where correct_count = 0;
