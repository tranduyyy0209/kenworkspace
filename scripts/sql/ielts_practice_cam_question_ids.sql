-- Cambridge Speaking uses text ids like cam:cambridge-20:test-1:p1:q1 (not UUID).
-- Run once in Supabase SQL Editor if logs show:
--   invalid input syntax for type uuid: "cam:cambridge-20:..."

-- ielts_practice (topic questions use UUID strings; cam ids are plain text)
alter table public.ielts_practice
  drop constraint if exists ielts_practice_question_id_fkey;

alter table public.ielts_practice
  alter column question_id type text using question_id::text;

-- ielts_speaking_shares (no-op if already text from ielts_speaking_shares.sql)
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'ielts_speaking_shares'
      and column_name = 'question_id'
      and udt_name = 'uuid'
  ) then
    alter table public.ielts_speaking_shares
      alter column question_id type text using question_id::text;
  end if;
end $$;

-- meta column for multi-take recordings (safe if already applied)
alter table public.ielts_practice
  add column if not exists meta jsonb not null default '{}'::jsonb;
