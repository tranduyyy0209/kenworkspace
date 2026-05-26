-- Public sharing for IELTS Writing (logged-in users can read is_public rows).
-- Run in Supabase SQL Editor after writing_progress exists.

alter table public.writing_progress
  add column if not exists is_public boolean not null default true;

comment on column public.writing_progress.is_public is
  'Legacy flag; shared links at /ielts-writing/view/... are readable without login.';

create index if not exists writing_progress_public_updated_idx
  on public.writing_progress (updated_at desc)
  where is_public = true;
