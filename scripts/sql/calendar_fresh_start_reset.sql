-- One-time wipe of stale calendar / study-grid data. Run in Supabase SQL editor.
-- After this, users add new events from the app; vocab push cursors restart at 0.

-- Per-user calendar events
delete from public.calendar_events;

-- Dedupe logs for calendar event reminders and vocab buckets
delete from public.calendar_reminder_sent;

-- Legacy shared study grid (UI removed; old rows confuse reminders)
delete from public.study_schedule_reminder_sent;

-- Reset shared grid payload (legacy study grid — UI removed)
update public.study_schedule_shared
set
  accounts = '["Hồng 1","Hồng 2","Hồng 3","Minh 1","Minh 2"]'::jsonb,
  by_date = '{}'::jsonb,
  time_display = 'vn',
  updated_at = now()
where id = 'global';

-- Optional: restart vocab word rotation for everyone
update public.vocab_push_cursor
set
  word_offset = 0,
  updated_at = now()
where true;

-- Clear pending vocab gate rows from the old gated flow
delete from public.vocab_push_gate;
