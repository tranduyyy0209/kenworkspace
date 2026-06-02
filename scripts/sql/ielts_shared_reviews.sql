-- Shared IELTS review notes (highlights + comments) per test — visible to everyone.
-- Run once in Supabase SQL Editor.

create table if not exists public.ielts_shared_reviews (
  exam_type text not null check (exam_type in ('reading', 'listening', 'writing', 'speaking_cam')),
  set_id text not null,
  test_id text not null,
  highlights jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (exam_type, set_id, test_id)
);

create index if not exists ielts_shared_reviews_updated_idx
  on public.ielts_shared_reviews (updated_at desc);

comment on table public.ielts_shared_reviews is
  'Public review notes for an IELTS test — all users and guests see the same highlights.';
