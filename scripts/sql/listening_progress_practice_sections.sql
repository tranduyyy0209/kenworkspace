-- Track completed listening practice sections (by question-type range).
-- Run once in Supabase SQL Editor.

alter table public.listening_progress
  add column if not exists completed_section_keys jsonb not null default '[]'::jsonb;

comment on column public.listening_progress.completed_section_keys is
  'Practice section keys (set|test|part|from-to|block) the user has submitted at least once.';
