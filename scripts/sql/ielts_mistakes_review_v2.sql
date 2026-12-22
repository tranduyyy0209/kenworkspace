-- Mistake log v2 (2026-12-22): paraphrase quiz + spelling with spaced review.

-- Paraphrase cards: what kind of paraphrase it is, a short tip, three
-- near-miss wrong answers for the quiz, and the flashcard it was moved to
-- (English → Vietnamese cards are vocabulary: they live in Flashcards and
-- are left out of the paraphrase review; the row is kept).
alter table public.ielts_paraphrase_cards
  add column if not exists pattern text,
  add column if not exists tip text,
  add column if not exists distractors jsonb,
  add column if not exists flashcard_id uuid;

-- Words to spell, each with its own review schedule.
create table if not exists public.ielts_spelling_words (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.auth_users (id) on delete cascade,
  word text not null,
  -- mistake: a Mistake log entry; listening: a near-miss in a Listening test;
  -- common: the list of words IELTS candidates often misspell.
  source text not null default 'common',
  set_id text,
  test_id text,
  question_number integer,
  -- What was written in the test (listening near-misses).
  wrote text,
  box integer not null default 0,
  due_at timestamptz not null default now(),
  streak integer not null default 0,
  attempts integer not null default 0,
  lapses integer not null default 0,
  last_at timestamptz,
  mastered_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, word)
);

create index if not exists ielts_spelling_words_user_due_idx
  on public.ielts_spelling_words (user_id, due_at);

alter table public.ielts_spelling_words enable row level security;
