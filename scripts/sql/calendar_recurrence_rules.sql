-- True recurrence engine for Calendar (Daily / Weekly / Monthly / Custom).
-- A series is ONE row in calendar_recurrence_rules — no occurrence rows are
-- materialized up front, even for "never ends" series. Occurrences (including
-- the very first one) are computed on read from the rule and merged with any
-- per-occurrence overrides in calendar_recurrence_exceptions (edit "this
-- event" / delete "this event"). Editing/deleting "this and following" splits
-- the rule into two rows at the split date. Plain (non-recurring) events and
-- the old bulk-materialized "Repeat weekly" rows (calendar_events.recurrence_group_id
-- with no matching row here) are completely unaffected.
-- Run in Supabase SQL editor.

create table if not exists public.calendar_recurrence_rules (
  series_id text primary key,
  user_id uuid not null,

  -- Template fields applied to every generated occurrence (same shape as
  -- calendar_events) — stored here, not on a materialized row, so the
  -- series survives independent of any single occurrence's lifecycle.
  title text not null,
  start_time text null,
  end_time text null,
  note text null,
  color text not null default 'blue',
  duration_days integer not null default 0, -- 0 = single day; N = end_date = date + N days

  freq text not null check (freq in ('DAILY', 'WEEKLY', 'MONTHLY')),
  interval_count integer not null default 1 check (interval_count >= 1),
  byweekday integer[] null, -- 0=Sun..6=Sat; only meaningful when freq='WEEKLY'
  dtstart_date date not null,
  until_date date null, -- inclusive; null = no date limit
  occurrence_count integer null check (occurrence_count is null or occurrence_count >= 1),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists calendar_recurrence_rules_user_id_idx
  on public.calendar_recurrence_rules (user_id);

create index if not exists calendar_recurrence_rules_range_idx
  on public.calendar_recurrence_rules (user_id, dtstart_date, until_date);

create table if not exists public.calendar_recurrence_exceptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  series_id text not null references public.calendar_recurrence_rules (series_id) on delete cascade,
  occurrence_date date not null, -- the ORIGINAL virtual date being overridden

  kind text not null check (kind in ('cancelled', 'modified')),

  -- Only populated when kind='modified' — full resolved field set so render
  -- logic never needs partial-merge logic against the rule template.
  title text null,
  date text null,
  end_date text null,
  start_time text null,
  end_time text null,
  note text null,
  color text null,

  created_at timestamptz not null default now(),
  unique (series_id, occurrence_date)
);

create index if not exists calendar_recurrence_exceptions_user_id_idx
  on public.calendar_recurrence_exceptions (user_id);

create index if not exists calendar_recurrence_exceptions_series_id_idx
  on public.calendar_recurrence_exceptions (series_id);
