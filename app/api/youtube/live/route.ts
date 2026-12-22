import { NextResponse } from "next/server";
import { memo } from "@/lib/server-memo";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import {
  getYoutubeApiKey,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

/** search.list ~100 units each — only check live for a few newest follows on “All channels”. */
const LIVE_CHANNEL_CAP = 3;
const LIVE_TTL_MS = 5 * 60_000;

export const dynamic = "force-dynamic";
export type YTLiveVideo = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  isLive: true;
  concurrentViewers?: number;
};

async function fetchLiveVideos(
  channelId: string,
  apiKey: string,
): Promise<YTLiveVideo[]> {
  const params = new URLSearchParams({
    part: "snippet",
    channelId,
    eventType: "live",
    type: "video",
    maxResults: "10",
    key: apiKey,
  });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  if (!res.ok) return [];
  const json = await res.json();
  return (json?.items ?? []).map((item: Record<string, unknown>) => {
    const id = item.id as Record<string, string>;
    const snippet = item.snippet as Record<string, unknown>;
    const thumbnails = snippet.thumbnails as Record<string, { url: string }>;
    return {
      videoId: id.videoId,
      title: snippet.title as string,
      thumbnail: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? `https://i.ytimg.com/vi/${id.videoId}/mqdefault.jpg`,
      channelId: snippet.channelId as string,
      channelTitle: snippet.channelTitle as string,
      publishedAt: snippet.publishedAt as string,
      isLive: true as const,
    };
  });
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY)
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");

  let channelIds: string[] = [];

  if (channelId) {
    channelIds = [channelId];
  } else {
    // All followed channels — search.list is ~100 units each; never fan-out unbounded.
    const db = supabaseForUserData();
    const { data } = await db
      .from("youtube_channels")
      .select("channel_id")
      .eq("user_id", user.id)
      .order("added_at", { ascending: false });
    channelIds = (data ?? []).map((r: { channel_id: string }) => r.channel_id).slice(0, LIVE_CHANNEL_CAP);
  }

  if (channelIds.length === 0) return NextResponse.json([]);

  // search.list costs 100 quota units and ~1 s: a channel's live state is kept 5 min.
  const results = await Promise.all(
    channelIds.map((id) => memo(`yt:live:${id}`, LIVE_TTL_MS, () => fetchLiveVideos(id, YT_KEY))),
  );
  return NextResponse.json(results.flat());
}
