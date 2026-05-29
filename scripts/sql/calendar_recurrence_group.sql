-- Link bulk-created weekly events so one action can delete the whole series.
alter table public.calendar_events
  add column if not exists recurrence_group_id text;

create index if not exists calendar_events_recurrence_group_id_idx
  on public.calendar_events (user_id, recurrence_group_id)
  where recurrence_group_id is not null;
