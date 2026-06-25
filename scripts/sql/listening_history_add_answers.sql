-- Add answers column to listening_history for per-attempt detail review.
-- Run once in Supabase SQL Editor.

alter table public.listening_history
  add column if not exists answers jsonb;
