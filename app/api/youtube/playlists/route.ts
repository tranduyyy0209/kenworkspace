import { NextResponse } from "next/server";
import { memoDeletePrefix } from "@/lib/server-memo";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

function extractPlaylistId(input: string): string | null {
  const trimmed = input.trim();
  // Direct playlist ID (PLxxx, OLxxx, UUxxx, etc.)
  if (/^(PL|OL|UU|FL|RD|LL|WL)[\w-]+$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
    return url.searchParams.get("list");
  } catch {
    return null;
  }
}

async function fetchPlaylistInfo(playlistId: string, apiKey: string) {
  const params = new URLSearchParams({
    part: "snippet,contentDetails",
    id: playlistId,
    key: apiKey,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/playlists?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return { ok: false as const, error: parseYoutubeGoogleApiError(text, res.status) };
  }
  const json = JSON.parse(text) as {
    items?: Array<{
      id: string;
      snippet: {
        title: string;
        thumbnails?: Record<string, { url?: string }>;
        channelTitle?: string;
      };
      contentDetails?: { itemCount?: number };
    }>;
  };
  const item = json?.items?.[0];
  if (!item) return { ok: false as const, error: "Playlist not found" };
  const thumbnails = item.snippet.thumbnails;
  return {
    ok: true as const,
    info: {
      playlistId: item.id,
      title: item.snippet.title,
      thumbnail: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "",
      channelTitle: item.snippet.channelTitle ?? "",
      videoCount: item.contentDetails?.itemCount ?? 0,
    },
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabaseForUserData()
    .from("youtube_playlists")
    .select("playlist_id,title,thumbnail,channel_title,video_count,added_at")
    .eq("user_id", user.id)
    .order("added_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Following list changed: rebuild the cached feed / live / up-next.
  memoDeletePrefix(`yt:u:${user.id}:`);

  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY)
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const playlistId = extractPlaylistId(body.url ?? "");
  if (!playlistId)
    return NextResponse.json({ error: "Cannot extract playlist ID from URL" }, { status: 400 });

  const fetched = await fetchPlaylistInfo(playlistId, YT_KEY);
  if (!fetched.ok) {
    const status = fetched.error === "Playlist not found" ? 404 : 502;
    return NextResponse.json({ error: fetched.error }, { status });
  }

  const { error } = await supabaseForUserData().from("youtube_playlists").upsert(
    {
      user_id: user.id,
      playlist_id: fetched.info.playlistId,
      title: fetched.info.title,
      thumbnail: fetched.info.thumbnail,
      channel_title: fetched.info.channelTitle,
      video_count: fetched.info.videoCount,
    },
    { onConflict: "user_id,playlist_id" },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(fetched.info);
}

export async function DELETE(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Following list changed: rebuild the cached feed / live / up-next.
  memoDeletePrefix(`yt:u:${user.id}:`);

  const { searchParams } = new URL(req.url);
  const playlistId = searchParams.get("playlistId");
  if (!playlistId) return NextResponse.json({ error: "playlistId required" }, { status: 400 });

  const { error } = await supabaseForUserData()
    .from("youtube_playlists")
    .delete()
    .eq("user_id", user.id)
    .eq("playlist_id", playlistId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
