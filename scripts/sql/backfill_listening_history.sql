`-- Backfill listening_history from existing listening_progress submissions.
-- Run once in Supabase SQL Editor.
-- Only inserts records for tests that were submitted with scores.

insert into public.listening_history (user_id, set_id, test_id, set_label, test_label, correct_count, total_count, band, date)
select
  user_id,
  set_id,
  test_id,
  initcap(replace(set_id, '-', ' '))  as set_label,
  initcap(replace(test_id, '-', ' ')) as test_label,
  correct_count,
  total_count,
  band,
  coalesce(submitted_at, updated_at)  as date
from public.listening_progress
where submitted_at is not null
  and correct_count is not null
  and total_count   is not null;
`