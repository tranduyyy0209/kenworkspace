import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import { parseYouTubeVideoId } from "@/lib/youtube-watch";

const YT_KEY = process.env.YOUTUBE_API_KEY;

type FetchVideoInfoResult =
  | { ok: true; info: {
      videoId: string;
      title: string;
      thumbnail: string;
      channelId: string;
      channelTitle: string;
      publishedAt: string;
    } }
  | { ok: false; error: string; status: number };

async function fetchVideoInfo(videoId: string): Promise<FetchVideoInfoResult> {
  if (!YT_KEY) {
    return {
      ok: false,
      error: "YOUTUBE_API_KEY not configured",
      status: 503,
    };
  }
  const params = new URLSearchParams({ part: "snippet", id: videoId, key: YT_KEY });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
  const text = await res.text();
  if (!res.ok) {
    let detail = `YouTube API error (${res.status})`;
    try {
      const j = JSON.parse(text) as { error?: { message?: string } };
      if (j.error?.message) detail = j.error.message;
    } catch {
      if (text) detail = `${detail}: ${text.slice(0, 200)}`;
    }
    return { ok: false, error: detail, status: 502 };
  }
  let json: { items?: Array<{ id: string; snippet: Record<string, unknown> }> };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { ok: false, error: "Invalid JSON from YouTube API", status: 502 };
  }
  const item = json?.items?.[0];
  if (!item) {
    return { ok: false, error: "Video not found", status: 404 };
  }
  const thumbnails = item.snippet.thumbnails as
    | Record<string, { url?: string }>
    | undefined;
  return {
    ok: true,
    info: {
      videoId: item.id,
      title: item.snippet.title as string,
      thumbnail:
        (thumbnails?.medium?.url ??
          thumbnails?.default?.url ??
          `https://i.ytimg.com/vi/${item.id}/mqdefault.jpg`) as string,
      channelId: (item.snippet.channelId ?? "") as string,
      channelTitle: (item.snippet.channelTitle ?? "") as string,
      publishedAt: (item.snippet.publishedAt ?? "") as string,
    },
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Try to include channel_id (added in scripts/sql/youtube_saved_videos_channel_id.sql).
  // If the column doesn't exist yet (migration not run), retry without it so
  // the page keeps working.
  type Row = {
    video_id: string;
    title: string;
    thumbnail: string;
    channel_id?: string | null;
    channel_title: string;
    published_at: string;
    added_at: string;
  };
  let data: Row[] | null = null;
  let error: { message: string } | null = null;

  const first = await supabaseServer
    .from("youtube_saved_videos")
    .select("video_id,title,thumbnail,channel_id,channel_title,published_at,added_at")
    .eq("user_id", user.id)
    .order("added_at", { ascending: false });
  data = first.data as Row[] | null;
  error = first.error;

  if (error && /channel_id/i.test(error.message)) {
    const fallback = await supabaseServer
      .from("youtube_saved_videos")
      .select("video_id,title,thumbnail,channel_title,published_at,added_at")
      .eq("user_id", user.id)
      .order("added_at", { ascending: false });
    data = fallback.data as Row[] | null;
    error = fallback.error;
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!YT_KEY)
    return NextResponse.json({ error: "YOUTUBE_API_KEY not configured" }, { status: 503 });

  let body: { url?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const videoId = parseYouTubeVideoId(body.url ?? "");
  if (!videoId)
    return NextResponse.json({ error: "Cannot extract video ID from URL" }, { status: 400 });

  const fetched = await fetchVideoInfo(videoId);
  if (!fetched.ok) {
    return NextResponse.json({ error: fetched.error }, { status: fetched.status });
  }
  const info = fetched.info;

  let { error } = await supabaseServer.from("youtube_saved_videos").upsert(
    {
      user_id: user.id,
      video_id: info.videoId,
      title: info.title,
      thumbnail: info.thumbnail,
      channel_id: info.channelId || null,
      channel_title: info.channelTitle,
      published_at: info.publishedAt,
    },
    { onConflict: "user_id,video_id" },
  );

  // Migration not run yet — retry without channel_id.
  if (error && /channel_id/i.test(error.message)) {
    ({ error } = await supabaseServer.from("youtube_saved_videos").upsert(
      {
        user_id: user.id,
        video_id: info.videoId,
        title: info.title,
        thumbnail: info.thumbnail,
        channel_title: info.channelTitle,
        published_at: info.publishedAt,
      },
      { onConflict: "user_id,video_id" },
    ));
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(info);
}

export async function DELETE(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get("videoId");
  if (!videoId) return NextResponse.json({ error: "videoId required" }, { status: 400 });

  const { error } = await supabaseServer
    .from("youtube_saved_videos")
    .delete()
    .eq("user_id", user.id)
    .eq("video_id", videoId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
