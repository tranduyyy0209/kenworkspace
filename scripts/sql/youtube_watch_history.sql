-- YouTube watch history + resume position, shared by every device the user logs in on
-- (lib/yt-resume.ts, /api/youtube/watch-history). Run in Supabase SQL Editor.

create table if not exists public.youtube_watch_history (
  user_id uuid not null references public.auth_users (id) on delete cascade,
  video_id text not null,
  title text,
  thumbnail text,
  channel_title text,
  -- Where the video was left off, in seconds; 0 once it was watched to the end.
  position_sec int not null default 0,
  duration_sec int not null default 0,
  watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index if not exists youtube_watch_history_user_recent_idx
  on public.youtube_watch_history (user_id, watched_at desc);

-- App API uses the service role (bypasses RLS); deny direct anon access.
alter table public.youtube_watch_history enable row level security;
