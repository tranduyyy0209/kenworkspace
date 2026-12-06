-- Stored YouTube transcripts (lib/youtube-transcript-store.ts). YouTube
-- refuses captions to datacenter servers such as Netlify's, so a transcript
-- fetched once (directly or through Supadata) is kept for every later open.
-- Public captions only; shared by all users. Safe to run more than once.

create table if not exists public.youtube_transcripts (
  video_id          text primary key,
  language          text not null,
  language_code     text not null,
  is_auto_generated boolean not null default false,
  segments          jsonb not null,           -- merged [{start, duration, text}]
  source            text not null,            -- 'youtube' | 'supadata'
  created_at        timestamptz not null default now()
);

-- Accessed only through the server's pg pool; no client policies.
alter table public.youtube_transcripts enable row level security;
