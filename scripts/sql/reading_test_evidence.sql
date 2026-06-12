-- Imported reading evidence (passage excerpts) + answer keys from engnovate.
-- Run once in Supabase SQL Editor, then: npx tsx scripts/import-reading-evidence-from-engnovate.ts <setId> <testId> --db

create table if not exists public.reading_test_evidence (
  set_id text not null,
  test_id text not null,
  question_number smallint not null check (question_number between 1 and 40),
  correct_answer text not null,
  evidence_text text not null default '',
  engnovate_post_id text,
  updated_at timestamptz not null default now(),
  primary key (set_id, test_id, question_number)
);

create index if not exists reading_test_evidence_test_idx
  on public.reading_test_evidence (set_id, test_id);

comment on table public.reading_test_evidence is
  'One-time import from engnovate process_ielts_reading_test; served by /api/ielts/reading/submit without runtime engnovate calls.';

alter table public.reading_test_evidence enable row level security;
