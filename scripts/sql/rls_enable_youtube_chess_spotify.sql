-- Supabase Security Advisor "RLS Disabled in Public" (Dec 2026).
-- These tables are only used by API routes through the service-role key
-- (lib/supabase-server supabaseForUserData), which bypasses RLS. Enabling RLS
-- with no policies blocks the public anon key from reading or changing them.
alter table public.youtube_playlists          enable row level security;
alter table public.youtube_saved_videos       enable row level security;
alter table public.youtube_my_playlists       enable row level security;
alter table public.youtube_my_playlist_items  enable row level security;
alter table public.youtube_channels           enable row level security;
alter table public.repertoire_lines           enable row level security;
alter table public.spotify_app_tokens         enable row level security;
