-- Custom IELTS Speaking topics + Writing prompts + public share columns.
-- Run once in Supabase SQL Editor.

-- ─── Speaking topics (user folders) ─────────────────────────────────────────

create table if not exists public.ielts_topics (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'New topic',
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.ielts_questions (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.ielts_topics (id) on delete cascade,
  text text not null,
  part text not null check (part in ('1', '2', '3')),
  created_at timestamptz not null default now()
);

create index if not exists ielts_questions_topic_id_idx
  on public.ielts_questions (topic_id);

create table if not exists public.ielts_topic_vocab (
  topic_id uuid primary key references public.ielts_topics (id) on delete cascade,
  items jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.ielts_topics
  add column if not exists is_public boolean not null default true;

comment on column public.ielts_topics.is_public is
  'When true, /ielts-speaking/topic/share/{id} is readable without login.';

-- ─── Writing custom prompts ─────────────────────────────────────────────────

create table if not exists public.writing_topics (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'New writing set',
  is_public boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.writing_prompts (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references public.writing_topics (id) on delete cascade,
  task smallint not null check (task in (1, 2)),
  prompt_text text not null default '',
  image_url text,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists writing_prompts_topic_id_idx
  on public.writing_prompts (topic_id, task, sort_order);

comment on table public.writing_topics is
  'User writing prompt sets; progress key set_id=custom:{id}, test_id=main.';

-- ─── Persist AI writing feedback ────────────────────────────────────────────

alter table public.writing_progress
  add column if not exists feedback jsonb not null default '{}'::jsonb;

comment on column public.writing_progress.feedback is
  'Persisted task1/task2 IELTS writing feedback JSON from /api/ielts-writing-feedback.';

-- ─── Shared review notes for custom speaking / writing ──────────────────────

alter table public.ielts_shared_reviews
  drop constraint if exists ielts_shared_reviews_exam_type_check;

alter table public.ielts_shared_reviews
  add constraint ielts_shared_reviews_exam_type_check
  check (exam_type in (
    'reading', 'listening', 'writing', 'speaking_cam',
    'speaking_topic', 'writing_custom'
  ));
