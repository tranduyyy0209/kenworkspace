import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { filterYoutubeVideosByMinDuration } from "@/lib/youtube-duration-filter";

const YT_KEY = process.env.YOUTUBE_API_KEY;

/** search.list costs ~100 quota units per request — cache identical queries. */
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const SEARCH_CACHE_MAX_KEYS = 80;

type CachedPayload = { exp: number; body: unknown };

const searchResponseCache = new Map<string, CachedPayload>();

export const dynamic = "force-dynamic";

function cacheSearchSet(normalizedQuery: string, body: unknown) {
  if (searchResponseCache.size >= SEARCH_CACHE_MAX_KEYS) {
    const oldest = searchResponseCache.keys().next().value;
    if (oldest !== undefined) searchResponseCache.delete(oldest);
  }
  searchResponseCache.set(normalizedQuery, { exp: Date.now() + SEARCH_CACHE_TTL_MS, body });
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!YT_KEY)
    return NextResponse.json({ error: "YOUTUBE_API_KEY not configured" }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ error: "q required" }, { status: 400 });

  const cacheKey = q.toLowerCase();
  const cached = searchResponseCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) {
    return NextResponse.json(cached.body);
  }

  const params = new URLSearchParams({
    part: "snippet",
    q,
    type: "video",
    maxResults: "20",
    key: YT_KEY,
  });

  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  if (!res.ok) return NextResponse.json({ error: "YouTube API error" }, { status: 502 });

  const json = await res.json();
  const items = (json?.items ?? []).map((item: Record<string, unknown>) => {
    const id = item.id as Record<string, string>;
    const snippet = item.snippet as Record<string, unknown>;
    const thumbnails = snippet.thumbnails as Record<string, { url: string }>;
    return {
      videoId: id.videoId,
      title: snippet.title as string,
      thumbnail: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "",
      channelTitle: snippet.channelTitle as string,
      channelId: snippet.channelId as string,
      publishedAt: snippet.publishedAt as string,
      liveBroadcastContent: snippet.liveBroadcastContent as string,
    };
  }).filter((v: { videoId: string }) => v.videoId);

  const filtered = await filterYoutubeVideosByMinDuration(items, YT_KEY);
  cacheSearchSet(cacheKey, filtered);
  return NextResponse.json(filtered);
}
