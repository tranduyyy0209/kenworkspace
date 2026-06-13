-- Preserve completion history when users retake a reading test or practice section.
-- Run once in Supabase SQL Editor.

alter table public.reading_progress
  add column if not exists ever_submitted_at timestamptz,
  add column if not exists completed_section_keys jsonb not null default '[]'::jsonb;

comment on column public.reading_progress.ever_submitted_at is
  'First submit timestamp; kept after retake so hub/history still shows the test was done.';

comment on column public.reading_progress.completed_section_keys is
  'Practice section keys (set|test|part|from-to) the user has submitted at least once.';

update public.reading_progress
set ever_submitted_at = submitted_at
where ever_submitted_at is null
  and submitted_at is not null;
