-- Writing mistakes (2026-12-27): the mistakes of a scored IELTS Writing essay join the diary
-- mistakes (same review, same schedule). Safe to run again.
alter table public.diary_mistakes
  add column if not exists source text not null default 'diary';
