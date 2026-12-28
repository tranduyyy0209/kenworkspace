import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  filterYoutubeSongs,
  filterYoutubeVideosByMinDurationWithFallback,
} from "@/lib/youtube-duration-filter";
import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

/** search.list costs ~100 quota units per request — cache identical queries. */
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000;
const SEARCH_CACHE_MAX_KEYS = 80;

type CachedPayload = { exp: number; body: unknown };

const searchResponseCache = new Map<string, CachedPayload>();

export const dynamic = "force-dynamic";

/** search.list returns titles HTML-escaped ("Rock &amp; Roll"). */
function decodeEntities(s: string): string {
  return s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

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

  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY)
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim();
  if (!q) return NextResponse.json({ error: "q required" }, { status: 400 });

  // Music icon: songs only (YouTube's Music category, song length), and only
  // ones that can play inside the app.
  const music = searchParams.get("music") === "1";
  const cacheKey = `${music ? "music" : "video"}:${q.toLowerCase()}`;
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
  if (music) {
    params.set("videoCategoryId", "10");
    params.set("videoEmbeddable", "true");
    params.set("maxResults", "50"); // same quota cost; the song filter drops some
  }

  const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return NextResponse.json(
      { error: parseYoutubeGoogleApiError(text, res.status) },
      { status: 502 },
    );
  }

  const json = JSON.parse(text) as { items?: Array<Record<string, unknown>> };
  const items = (json?.items ?? []).map((item: Record<string, unknown>) => {
    const id = item.id as Record<string, string>;
    const snippet = item.snippet as Record<string, unknown>;
    const thumbnails = snippet.thumbnails as Record<string, { url: string }>;
    return {
      videoId: id.videoId,
      title: decodeEntities(snippet.title as string),
      thumbnail: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "",
      channelTitle: decodeEntities(snippet.channelTitle as string),
      channelId: snippet.channelId as string,
      publishedAt: snippet.publishedAt as string,
      liveBroadcastContent: snippet.liveBroadcastContent as string,
    };
  }).filter((v: { videoId: string }) => v.videoId);

  const filtered = music
    ? await filterYoutubeSongs(items, q, YT_KEY)
    : await filterYoutubeVideosByMinDurationWithFallback(items, YT_KEY);
  cacheSearchSet(cacheKey, filtered);
  return NextResponse.json(filtered);
}
