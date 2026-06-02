-- IELTS Reading + Listening: persisted highlights/comments + public sharing.
-- Mirrors writing_progress.highlights / is_public.
-- Run once in Supabase SQL Editor (after ielts_exam_progress.sql).

alter table public.reading_progress
  add column if not exists highlights jsonb not null default '[]'::jsonb,
  add column if not exists is_public boolean not null default true;

alter table public.listening_progress
  add column if not exists highlights jsonb not null default '[]'::jsonb,
  add column if not exists is_public boolean not null default true;

comment on column public.reading_progress.highlights is
  'Highlights + inline comments (jsonb array). Shared via /ielts-reading/{set}/{test}?author={username}.';
comment on column public.listening_progress.highlights is
  'Highlights + inline comments (jsonb array). Shared via /listening/{set}/{test}?author={username}.';

create index if not exists reading_progress_public_updated_idx
  on public.reading_progress (updated_at desc)
  where is_public = true;
create index if not exists listening_progress_public_updated_idx
  on public.listening_progress (updated_at desc)
  where is_public = true;
