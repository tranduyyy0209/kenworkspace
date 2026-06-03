-- IELTS Speaking: shared attempts (tutor link) + audio bucket
-- Run in Supabase SQL editor. Create storage bucket in Dashboard if needed:
--   Bucket id: ielts-speaking-audio (private; signed URLs from API)

create table if not exists public.ielts_speaking_shares (
  share_id text primary key,
  question_id text not null,
  question_text text not null,
  part text not null check (part in ('1', '2', '3')),
  topic_name text,
  transcript text not null default '',
  audio_path text not null,
  feedback jsonb not null default '{}'::jsonb,
  fluency jsonb,
  duration_sec numeric,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists ielts_speaking_shares_question_id_key
  on public.ielts_speaking_shares (question_id);

create index if not exists ielts_speaking_shares_question_id_idx
  on public.ielts_speaking_shares (question_id);

create index if not exists ielts_speaking_shares_created_at_idx
  on public.ielts_speaking_shares (created_at desc);

comment on table public.ielts_speaking_shares is
  'Public speaking practice shares at /ielts-speaking/share/{shareId} — no login.';

-- Optional: pending audio path between record and feedback (exam flow)
alter table public.ielts_practice
  add column if not exists meta jsonb not null default '{}'::jsonb;

-- Cambridge cam:* question ids need text question_id (see ielts_practice_cam_question_ids.sql)
