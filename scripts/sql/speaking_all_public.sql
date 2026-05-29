-- Force all IELTS speaking shares public (tutor link, no login).
-- Run once in Supabase SQL Editor (after ielts_speaking_shares exists).

alter table public.ielts_speaking_shares
  add column if not exists is_public boolean not null default true;

alter table public.ielts_speaking_shares
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists ielts_speaking_shares_question_id_key
  on public.ielts_speaking_shares (question_id);

update public.ielts_speaking_shares
set is_public = true
where is_public is distinct from true;

comment on column public.ielts_speaking_shares.is_public is
  'Always true: /ielts-speaking/share/{shareId} is readable without login.';
