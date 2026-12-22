import { isIeltsWatchFolder } from "@/lib/daily-ielts-watch";
import { memo } from "@/lib/server-memo";
import { filterYoutubeVideosByMinDuration } from "@/lib/youtube-duration-filter";
import { supabaseForUserData } from "@/lib/supabase-server";
import { getYoutubeApiKey } from "@/lib/youtube-api-key";

export type YoutubeUpNextItem = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
  source: "ielts_playlist" | "followed_channel" | "same_channel";
};

type FeedVideo = {
  videoId: string;
  title: string;
  thumbnail: string;
  channelId: string;
  channelTitle: string;
  publishedAt: string;
};

/** Playlist pages: 10 min. Channel → uploads playlist never changes: 1 day. */
const PLAYLIST_TTL_MS = 10 * 60_000;
const UPLOADS_ID_TTL_MS = 24 * 60 * 60_000;
/** The finished list for one video. */
const UP_NEXT_TTL_MS = 10 * 60_000;

function getPlaylistItems(playlistId: string, maxResults: number): Promise<FeedVideo[]> {
  return memo(
    `yt:upnext-pl:${playlistId}:${maxResults}`,
    PLAYLIST_TTL_MS,
    () => fetchPlaylistItems(playlistId, maxResults),
    (items) => items.length > 0,
  );
}

async function fetchPlaylistItems(
  playlistId: string,
  maxResults: number,
): Promise<FeedVideo[]> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return [];
  const params = new URLSearchParams({
    part: "snippet",
    playlistId,
    maxResults: String(Math.min(maxResults, 25)),
    key: YT_KEY,
  });
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?${params}`,
    { signal: AbortSignal.timeout(12_000) },
  );
  if (!res.ok) return [];
  const json = await res.json();
  const items = (json?.items ?? [])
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
          thumbnails?.medium?.url ??
          thumbnails?.default?.url ??
          `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
        channelId: (snippet!.videoOwnerChannelId as string) ?? "",
        channelTitle: (snippet!.videoOwnerChannelTitle as string) ?? "",
        publishedAt: (snippet!.publishedAt as string) ?? "",
      };
    })
    .filter(Boolean) as FeedVideo[];
  if (!items.length) return items;
  return filterYoutubeVideosByMinDuration(items, YT_KEY);
}

async function getChannelRecentVideos(
  channelId: string,
  per: number,
): Promise<FeedVideo[]> {
  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY) return [];
  const chParams = new URLSearchParams({
    part: "contentDetails",
    id: channelId,
    key: YT_KEY,
  });
  const uploads = await memo(
    `yt:uploads:${channelId}`,
    UPLOADS_ID_TTL_MS,
    async () => {
      const chRes = await fetch(
        `https://www.googleapis.com/youtube/v3/channels?${chParams}`,
        { signal: AbortSignal.timeout(12_000) },
      );
      if (!chRes.ok) return "";
      const chJson = await chRes.json();
      return (chJson?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads as string | undefined) ?? "";
    },
    (id) => id !== "",
  );
  if (!uploads) return [];
  return getPlaylistItems(uploads, per);
}

export function fetchYoutubeUpNext(opts: {
  userId: string;
  videoId: string;
  channelId?: string | null;
  limit?: number;
}): Promise<YoutubeUpNextItem[]> {
  const limit = opts.limit ?? 12;
  return memo(
    `yt:u:${opts.userId}:upnext:${opts.videoId.trim()}:${opts.channelId?.trim() ?? ""}:${limit}`,
    UP_NEXT_TTL_MS,
    () => buildUpNext(opts.userId, opts.videoId, opts.channelId, limit),
    (items) => items.length > 0,
  );
}

async function buildUpNext(
  userId: string,
  videoId: string,
  channelIdRaw: string | null | undefined,
  limit: number,
): Promise<YoutubeUpNextItem[]> {
  const exclude = new Set([videoId.trim()]);
  const channelId = channelIdRaw?.trim() || null;
  const db = supabaseForUserData();

  const [{ data: playlists }, { data: channels }] = await Promise.all([
    db
      .from("youtube_playlists")
      .select("playlist_id, title")
      .eq("user_id", userId),
    db
      .from("youtube_channels")
      .select("channel_id")
      .eq("user_id", userId),
  ]);

  const ieltsPlaylistIds = (playlists ?? [])
    .filter((p) => isIeltsWatchFolder((p as { title: string }).title))
    .map((p) => (p as { playlist_id: string }).playlist_id)
    .slice(0, 4);

  const followedIds = (channels ?? [])
    .map((c) => (c as { channel_id: string }).channel_id)
    .filter((cid) => cid !== channelId)
    .slice(0, 6);

  // Every source at once (they used to be fetched one after another, ~2 s);
  // the result keeps the same order: IELTS playlists, same channel, followed.
  const [ieltsLists, sameChannel, followedLists] = await Promise.all([
    Promise.all(ieltsPlaylistIds.map((id) => getPlaylistItems(id, 15))),
    channelId ? getChannelRecentVideos(channelId, 12) : Promise.resolve([] as FeedVideo[]),
    Promise.all(followedIds.map((cid) => getChannelRecentVideos(cid, 5))),
  ]);

  const results: YoutubeUpNextItem[] = [];
  const seen = new Set<string>();
  const push = (v: FeedVideo, source: YoutubeUpNextItem["source"]) => {
    if (results.length >= limit || exclude.has(v.videoId) || seen.has(v.videoId)) return;
    seen.add(v.videoId);
    results.push({ ...v, source });
  };
  for (const list of ieltsLists) for (const v of list) push(v, "ielts_playlist");
  for (const v of sameChannel) push(v, "same_channel");
  for (const list of followedLists) for (const v of list) push(v, "followed_channel");
  return results;
}
