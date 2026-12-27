-- Speaking mistakes (2026-12-27): wrong phrases from scored IELTS Speaking answers,
-- said again out loud from Mistake log until they are right twice. Safe to run again.

create table if not exists public.speaking_mistakes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  -- The wrong phrase in plain form (see normalizePhrase): one row per mistake.
  phrase_key text not null,
  wrote text not null,
  correct text not null,
  also_accept text[] not null default '{}',
  -- What was said around it; holds `wrote` word for word.
  sentence text not null,
  -- A nudge shown before answering, never the answer; and the rule, shown after.
  hint text not null default '',
  tip text not null default '',
  question_id text not null,
  question_text text not null default '',
  -- The recording it was last found in, so the same answer is never read twice.
  take text not null,
  seen_count integer not null default 1,
  -- Right answers in a row; 2 = done (mastered_at). Wrong → 0, back tomorrow.
  streak smallint not null default 0,
  attempts integer not null default 0,
  lapses integer not null default 0,
  due_at timestamptz not null default now(),
  last_at timestamptz,
  mastered_at timestamptz,
  -- "Not a mistake": kept, so it is never added again.
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, phrase_key)
);

alter table public.speaking_mistakes enable row level security;
