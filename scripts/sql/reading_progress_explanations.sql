-- Persist reading review data (explanations + answer key snapshot) on submit.
-- Run once in Supabase SQL Editor (after ielts_exam_progress.sql).

alter table public.reading_progress
  add column if not exists explanations_by_question jsonb not null default '{}'::jsonb,
  add column if not exists correct_answers jsonb,
  add column if not exists time_taken_seconds integer check (time_taken_seconds is null or time_taken_seconds >= 0);

comment on column public.reading_progress.explanations_by_question is
  'Per-question review: { "1": { "correctAnswer", "evidence", "source" } } from bulk submit.';
comment on column public.reading_progress.correct_answers is
  'Answer key snapshot at submit time (string or string[] per question).';
comment on column public.reading_progress.time_taken_seconds is
  'Optional elapsed seconds when the test was submitted.';
