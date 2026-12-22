-- Rows only stop a reminder being sent twice for the same slot; once the slot
-- has passed they are useless. The cron prunes rows older than 30 days, using
-- this index (the table had grown to ~47k rows for one user).
create index if not exists calendar_reminder_sent_sent_at_idx
  on public.calendar_reminder_sent (sent_at);
