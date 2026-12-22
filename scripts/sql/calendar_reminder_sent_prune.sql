-- Rows only stop a reminder being sent twice for the same slot; once the slot
-- has passed they are useless. Rows older than 30 days were deleted once on
-- 2026-12-22 (41,593 of ~47k); this index makes such a delete cheap.
--   delete from public.calendar_reminder_sent where sent_at < now() - interval '30 days';
create index if not exists calendar_reminder_sent_sent_at_idx
  on public.calendar_reminder_sent (sent_at);
