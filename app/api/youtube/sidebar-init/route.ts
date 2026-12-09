import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

/** GET /api/youtube/sidebar-init — channels, playlists, saved, my-playlists in one call. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const uid = user.id;
  const [channelsRes, playlistsRes, savedRes, myPlaylistsRes] = await Promise.all([
    supabaseForUserData()
      .from("youtube_channels")
      .select("channel_id,title,thumbnail,handle,added_at")
      .eq("user_id", uid)
      .order("added_at", { ascending: false }),
    supabaseForUserData()
      .from("youtube_playlists")
      .select("playlist_id,title,thumbnail,channel_title,video_count,added_at")
      .eq("user_id", uid)
      .order("added_at", { ascending: false }),
    supabaseForUserData()
      .from("youtube_saved_videos")
      .select("video_id,title,thumbnail,channel_id,channel_title,published_at,added_at")
      .eq("user_id", uid)
      .order("added_at", { ascending: false }),
    supabaseForUserData()
      .from("youtube_my_playlists")
      .select("id,name,created_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
  ]);

  const firstErr =
    channelsRes.error ?? playlistsRes.error ?? savedRes.error ?? myPlaylistsRes.error;
  if (firstErr) {
    return NextResponse.json({ error: firstErr.message }, { status: 500 });
  }

  return NextResponse.json({
    channels: channelsRes.data ?? [],
    playlists: playlistsRes.data ?? [],
    saved: savedRes.data ?? [],
    myPlaylists: myPlaylistsRes.data ?? [],
  });
}
