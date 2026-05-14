-- Watch Together: playlist rows are shared across all authenticated users.
-- Any signed-in user can SELECT / UPDATE / DELETE rows; INSERT still ties row to auth.uid().
-- Run in Supabase SQL Editor after `watch_playlist` exists.

alter table public.watch_playlist enable row level security;

drop policy if exists "watch_playlist_select_own" on public.watch_playlist;
drop policy if exists "watch_playlist_select_authenticated" on public.watch_playlist;

create policy "watch_playlist_select_authenticated" on public.watch_playlist
  for select to authenticated
  using (true);

drop policy if exists "watch_playlist_insert_own" on public.watch_playlist;

create policy "watch_playlist_insert_own" on public.watch_playlist
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "watch_playlist_update_own" on public.watch_playlist;
drop policy if exists "watch_playlist_update_authenticated" on public.watch_playlist;

create policy "watch_playlist_update_authenticated" on public.watch_playlist
  for update to authenticated
  using (true)
  with check (true);

drop policy if exists "watch_playlist_delete_own" on public.watch_playlist;
drop policy if exists "watch_playlist_delete_authenticated" on public.watch_playlist;

create policy "watch_playlist_delete_authenticated" on public.watch_playlist
  for delete to authenticated
  using (true);

comment on table public.watch_playlist is 'Shared Watch Together playlist (YouTube + R2 URLs); user_id = who added the clip.';
