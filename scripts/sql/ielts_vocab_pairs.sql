-- Cache for AI-generated reading vocab paraphrase pairs per test.
-- Run once in Supabase SQL Editor.

create table if not exists public.ielts_vocab_pairs (
  id          bigint generated always as identity primary key,
  set_id      text not null,
  test_id     text not null,
  pairs       jsonb not null default '[]',
  created_at  timestamptz not null default now(),
  unique(set_id, test_id)
);

alter table public.ielts_vocab_pairs enable row level security;

create policy "Public can read vocab pairs"
  on public.ielts_vocab_pairs for select
  using (true);

comment on table public.ielts_vocab_pairs is
  'AI-generated B2 paraphrase pairs (passage ↔ question) per reading test. Public read, server-only write.';
