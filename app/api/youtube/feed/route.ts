import { NextResponse } from "next/server";
import { memo, memoDeletePrefix } from "@/lib/server-memo";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { filterYoutubeVideosByMinDurationWithFallback } from "@/lib/youtube-duration-filter";
import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

/** In-memory cache: resolves duplicate channels.list calls across requests (warm Node process). */
const UPLOADS_PLAYLIST_TTL_MS = 12 * 60 * 60 * 1000;
const uploadsPlaylistCache = new Map<string, { uploads: string; exp: number }>();

function sanitizeYoutubeUserMessage(text: string): string {
  return text
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cacheGetUploadsPlaylist(key: string): string | null {
  const row = uploadsPlaylistCache.get(key);
  if (!row || row.exp <= Date.now()) {
    if (row) uploadsPlaylistCache.delete(key);
    return null;
  }
  return row.uploads;
}

function cacheSetUploadsPlaylist(key: string, uploads: string) {
  uploadsPlaylistCache.set(key, { uploads, exp: Date.now() + UPLOADS_PLAYLIST_TTL_MS });
}

function isQuotaExceededDetail(detail: string): boolean {
  const d = detail.toLowerCase();
  return d.includes("quotaexceeded") || d.includes("exceeded your quota") || d.includes("quota exceeded");
}

function dedupeFailureDetails(parts: string[]): string {
  const cleaned = [...new Set(parts.map(sanitizeYoutubeUserMessage).filter(Boolean))];
  if (cleaned.length === 0) return "";
  if (cleaned.length === 1) return cleaned[0];
  if (cleaned.every(isQuotaExceededDetail)) return cleaned[0];
  return cleaned.join(" ");
}

/** One channels.list request accepts up to 50 ids — still ~1 quota unit total (huge vs N separate calls). */
const CHANNELS_LIST_BULK_MAX = 50;

async function bulkResolveUploadsPlaylistIds(channelIds: string[]): Promise<Map<string, string>> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return new Map();
  const result = new Map<string, string>();
  const needFetch: string[] = [];

  for (const cid of channelIds) {
    const c = cid.trim();
    if (!c) continue;
    const hit = cacheGetUploadsPlaylist(`id:${c}`);
    if (hit) result.set(c, hit);
    else needFetch.push(c);
  }

  for (let i = 0; i < needFetch.length; i += CHANNELS_LIST_BULK_MAX) {
    const chunk = needFetch.slice(i, i + CHANNELS_LIST_BULK_MAX);
    const params = new URLSearchParams({
      part: "contentDetails",
      key: YT_KEY!,
      id: chunk.join(","),
    });
    const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
    const text = await res.text();
    if (!res.ok) {
      if (process.env.NODE_ENV === "development") {
        console.error("[youtube/feed] channels.list bulk", res.status, text.slice(0, 400));
      }
      continue;
    }
    let json: {
      items?: Array<{
        id?: string;
        contentDetails?: { relatedPlaylists?: { uploads?: string } };
      }>;
    };
    try {
      json = JSON.parse(text) as typeof json;
    } catch {
      continue;
    }
    for (const item of json.items ?? []) {
      const id = item.id;
      const uploads = item.contentDetails?.relatedPlaylists?.uploads;
      if (typeof id === "string" && typeof uploads === "string" && uploads.length > 0) {
        result.set(id, uploads);
        cacheSetUploadsPlaylist(`id:${id}`, uploads);
      }
    }
  }

  return result;
}

/** User-specific merged feed must never be statically cached. */
export const dynamic = "force-dynamic";

export type YTVideo = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  duration?: string;
};

/** Reads `relatedPlaylists.uploads` via channels.list — `q` is either `{ id }` or `{ forHandle }`. */
async function readUploadsPlaylistFromChannelsApi(
  q: Record<string, string>,
): Promise<{ ok: true; uploads: string } | { ok: false; detail: string }> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) {
    return { ok: false, detail: YOUTUBE_KEY_MISSING_MESSAGE };
  }
  const params = new URLSearchParams({ part: "contentDetails", key: YT_KEY, ...q });
  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const text = await res.text();

  if (!res.ok) {
    let detail = `YouTube channels.list HTTP ${res.status}`;
    try {
      const j = JSON.parse(text) as {
        error?: { message?: string; errors?: Array<{ reason?: string; domain?: string }> };
      };
      if (j.error?.message) detail = j.error.message;
      else if (j.error?.errors?.[0]?.reason) detail = `${j.error.errors[0].reason}${j.error.errors[0].domain ? ` (${j.error.errors[0].domain})` : ""}`;
    } catch {
      if (text) detail = `${detail}: ${text.slice(0, 240)}`;
    }
    if (process.env.NODE_ENV === "development") console.error("[youtube/feed] channels.list", q, detail);
    return { ok: false, detail: sanitizeYoutubeUserMessage(detail) };
  }

  let json: {
    items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>;
  };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { ok: false, detail: "Invalid JSON from YouTube (channels.list)" };
  }

  const uploads = json?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (typeof uploads === "string" && uploads.length > 0) return { ok: true, uploads };

  const label = "id" in q ? `id=${q.id}` : `forHandle=${q.forHandle}`;
  return {
    ok: false,
    detail:
      json.items?.length === 0
        ? `No channel found for ${label} (wrong id/handle or channel unavailable)`
        : `Channel matched but no uploads playlist (${label})`,
  };
}

/**
 * Resolve the channel's "uploads" playlist id.
 * Some rows only have a stable handle in DB; id lookup can fail if the stored channel id is stale/wrong.
 */
async function resolveUploadsPlaylistId(
  channelRef: string,
  handleHint?: string | null,
): Promise<{ uploads: string | null; detail: string }> {
  const ref = channelRef.trim();
  if (!ref) return { uploads: null, detail: "Empty channel reference" };

  const cleanHint = handleHint?.trim().replace(/^@/, "") ?? "";

  for (const key of [`id:${ref}`, ...(cleanHint ? [`handle:${cleanHint}`] : [])]) {
    const hit = cacheGetUploadsPlaylist(key);
    if (hit) {
      cacheSetUploadsPlaylist(`id:${ref}`, hit);
      if (cleanHint) cacheSetUploadsPlaylist(`handle:${cleanHint}`, hit);
      return { uploads: hit, detail: "" };
    }
  }

  const failures: string[] = [];

  const byId = await readUploadsPlaylistFromChannelsApi({ id: ref });
  if (byId.ok) {
    cacheSetUploadsPlaylist(`id:${ref}`, byId.uploads);
    if (cleanHint) cacheSetUploadsPlaylist(`handle:${cleanHint}`, byId.uploads);
    return { uploads: byId.uploads, detail: "" };
  }
  failures.push(byId.detail);
  // Second channels.list doubles quota use; skip when quota is already exhausted.
  if (isQuotaExceededDetail(byId.detail)) {
    return { uploads: null, detail: dedupeFailureDetails(failures) };
  }

  const hints = new Set<string>();
  if (cleanHint) hints.add(cleanHint);
  if (!/^UC[\w-]{22}$/.test(ref)) hints.add(ref.replace(/^@/, ""));

  for (const h of hints) {
    if (!h) continue;
    const byHandle = await readUploadsPlaylistFromChannelsApi({ forHandle: h });
    if (byHandle.ok) {
      cacheSetUploadsPlaylist(`id:${ref}`, byHandle.uploads);
      cacheSetUploadsPlaylist(`handle:${h}`, byHandle.uploads);
      return { uploads: byHandle.uploads, detail: "" };
    }
    failures.push(byHandle.detail);
    if (isQuotaExceededDetail(byHandle.detail)) {
      return { uploads: null, detail: dedupeFailureDetails(failures) };
    }
  }

  if (process.env.NODE_ENV === "development") {
    console.warn("[youtube/feed] uploads playlist unresolved", ref, failures);
  }
  return { uploads: null, detail: dedupeFailureDetails(failures) };
}

/** A playlist page barely changes within minutes: keep it 10 min (also saves YouTube quota). */
const PLAYLIST_PAGE_TTL_MS = 10 * 60_000;
/** The merged "All channels" feed of one user. */
const MERGED_FEED_TTL_MS = 5 * 60_000;

function getVideosFromPlaylist(
  playlistId: string,
  maxResults: number,
  pageToken?: string,
): Promise<{ items: YTVideo[]; nextPageToken?: string; error?: string }> {
  return memo(
    `yt:pl:${playlistId}:${maxResults}:${pageToken ?? ""}`,
    PLAYLIST_PAGE_TTL_MS,
    () => fetchVideosFromPlaylist(playlistId, maxResults, pageToken),
    (r) => !r.error,
  );
}

async function fetchVideosFromPlaylist(
  playlistId: string,
  maxResults: number,
  pageToken?: string,
): Promise<{ items: YTVideo[]; nextPageToken?: string; error?: string }> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return { items: [], error: YOUTUBE_KEY_MISSING_MESSAGE };
  const params = new URLSearchParams({
    part: "snippet",
    playlistId,
    maxResults: String(maxResults),
    key: YT_KEY,
  });
  if (pageToken) params.set("pageToken", pageToken);
  const res = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`);
  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    const detail = parseYoutubeGoogleApiError(errBody, res.status);
    if (process.env.NODE_ENV === "development") {
      console.error("[youtube/feed] playlistItems failed", res.status, errBody.slice(0, 500));
    }
    return { items: [], error: detail };
  }
  const json = await res.json();
  const raw: YTVideo[] = (json?.items ?? [])
    .map((item: Record<string, unknown>) => {
      const snippet = item.snippet as Record<string, unknown> | undefined;
      const rid = snippet?.resourceId as Record<string, unknown> | undefined;
      const vid = rid?.videoId as string | undefined;
      if (!vid) return null;
      const thumbnails = snippet!.thumbnails as Record<string, { url: string }>;
      return {
        videoId: vid,
        title: (snippet!.title as string) ?? "",
        thumbnail:
          (thumbnails?.medium?.url ??
            thumbnails?.default?.url ??
            `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`),
        channelId: (snippet!.videoOwnerChannelId as string) ?? "",
        channelTitle: (snippet!.videoOwnerChannelTitle as string) ?? "",
        publishedAt: (snippet!.publishedAt as string) ?? "",
      };
    })
    .filter(Boolean) as YTVideo[];
  const items = await filterYoutubeVideosByMinDurationWithFallback(raw, YT_KEY!);
  return { items, nextPageToken: json?.nextPageToken };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!getYoutubeApiKey())
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");
  const playlistId = searchParams.get("playlistId");
  const pageToken = searchParams.get("pageToken") ?? undefined;
  // YouTube playlistItems caps at 50 per page; for the merged "all channels"
  // view we still want a small per-channel slice so the homepage feed loads fast.
  const perChannel = Math.min(Number(searchParams.get("per") ?? "10"), 50);
  // Refresh button: drop the cached pages so this answer is straight from YouTube.
  if (searchParams.get("fresh") === "1") {
    memoDeletePrefix("yt:pl:");
    memoDeletePrefix(`yt:u:${user.id}:feed`);
  }

  // Direct playlist fetch — paged response so the client can "Load more".
  if (playlistId) {
    const page = await getVideosFromPlaylist(playlistId, perChannel, pageToken);
    if (page.error) {
      return NextResponse.json({ error: page.error }, { status: 502 });
    }
    return NextResponse.json(page);
  }

  // Single channel — paged response.
  if (channelId) {
    const db = supabaseForUserData();
    const { data: row } = await db
      .from("youtube_channels")
      .select("handle")
      .eq("user_id", user.id)
      .eq("channel_id", channelId)
      .maybeSingle();
    const { uploads: uploadPid, detail } = await resolveUploadsPlaylistId(channelId, row?.handle ?? null);
    if (!uploadPid) {
      const base =
        detail ||
        "Could not resolve this channel's uploads playlist. Try removing and re-adding the channel.";
      const quotaHint = isQuotaExceededDetail(base)
        ? " (Daily quota resets on Google’s Pacific schedule; you can request a higher cap in Cloud Console → APIs → YouTube Data API v3 → Quotas.)"
        : "";
      return NextResponse.json({ error: `${base}${quotaHint}` }, { status: 422 });
    }
    const page = await getVideosFromPlaylist(uploadPid, perChannel, pageToken);
    if (page.error) {
      return NextResponse.json({ error: page.error }, { status: 502 });
    }
    return NextResponse.json(page);
  }

  // Merged "all channels" view — array response (no pagination across channels).
  const merged = await memo(
    `yt:u:${user.id}:feed:${perChannel}`,
    MERGED_FEED_TTL_MS,
    () => buildMergedFeed(user.id, perChannel),
    (r) => !("error" in r),
  );
  if ("error" in merged) return NextResponse.json({ error: merged.error }, { status: 500 });
  return NextResponse.json(merged.items);
}

async function buildMergedFeed(
  userId: string,
  perChannel: number,
): Promise<{ items: YTVideo[] } | { error: string }> {
  const db = supabaseForUserData();
  // One read: ids and handles together.
  const { data, error: chErr } = await db
    .from("youtube_channels")
    .select("channel_id, handle")
    .eq("user_id", userId);
  if (chErr) {
    console.error("[youtube/feed] youtube_channels select", chErr.message);
    return { error: chErr.message };
  }
  const rows = (data ?? []) as { channel_id: string; handle: string | null }[];
  const channelIds = rows.map((r) => r.channel_id);

  if (channelIds.length === 0) return { items: [] };

  const mergedCap = 10;
  const capped = channelIds.slice(0, mergedCap);
  const handleByCid = new Map<string, string>();
  for (const r of rows) {
    if (r.handle?.trim()) handleByCid.set(r.channel_id, r.handle.trim());
  }

  const bulkPlaylists = await bulkResolveUploadsPlaylistIds(capped);

  const allVideos = await Promise.all(
    capped.map(async (cid) => {
      let uploadPid = bulkPlaylists.get(cid) ?? null;
      if (!uploadPid) {
        const { uploads } = await resolveUploadsPlaylistId(cid, handleByCid.get(cid) ?? null);
        uploadPid = uploads;
      }
      if (!uploadPid) return [];
      const { items } = await getVideosFromPlaylist(uploadPid, Math.min(perChannel, 20));
      return items;
    }),
  );

  const merged = allVideos
    .flat()
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  if (merged.length === 0 && channelIds.length > 0 && process.env.NODE_ENV === "development") {
    console.warn(
      "[youtube/feed] merged feed empty but user has",
      channelIds.length,
      "channels — check YT API key, quota, or playlistItems errors above",
    );
  }

  return { items: merged };
}
