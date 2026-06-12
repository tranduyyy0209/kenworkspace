-- Optional cache for engnovate reading explanations (server-side).
-- Run once in Supabase SQL Editor.

create table if not exists public.ielts_explanation_cache (
  cache_key text primary key,
  test_id text not null,
  section_id text not null,
  part_number smallint not null,
  question_number_in_section smallint not null,
  parsed jsonb not null,
  raw_text text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ielts_explanation_cache_lookup_idx
  on public.ielts_explanation_cache (test_id, section_id, part_number, question_number_in_section);

comment on table public.ielts_explanation_cache is
  'Cached engnovate reading answer explanations keyed by test/section/part/question.';

alter table public.ielts_explanation_cache enable row level security;
