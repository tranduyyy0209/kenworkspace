import { isIeltsWatchFolder } from "@/lib/daily-ielts-watch";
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

async function getPlaylistItems(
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
  const chRes = await fetch(
    `https://www.googleapis.com/youtube/v3/channels?${chParams}`,
    { signal: AbortSignal.timeout(12_000) },
  );
  if (!chRes.ok) return [];
  const chJson = await chRes.json();
  const uploads =
    chJson?.items?.[0]?.contentDetails?.relatedPlaylists?.uploads as
      | string
      | undefined;
  if (!uploads) return [];
  return getPlaylistItems(uploads, per);
}

export async function fetchYoutubeUpNext(opts: {
  userId: string;
  videoId: string;
  channelId?: string | null;
  limit?: number;
}): Promise<YoutubeUpNextItem[]> {
  const limit = opts.limit ?? 12;
  const exclude = new Set([opts.videoId.trim()]);
  const db = supabaseForUserData();

  const [{ data: playlists }, { data: channels }] = await Promise.all([
    db
      .from("youtube_playlists")
      .select("playlist_id, title")
      .eq("user_id", opts.userId),
    db
      .from("youtube_channels")
      .select("channel_id")
      .eq("user_id", opts.userId),
  ]);

  const ieltsPlaylistIds = (playlists ?? [])
    .filter((p) => isIeltsWatchFolder((p as { title: string }).title))
    .map((p) => (p as { playlist_id: string }).playlist_id);

  const followedIds = (channels ?? []).map(
    (c) => (c as { channel_id: string }).channel_id,
  );

  const results: YoutubeUpNextItem[] = [];
  const seen = new Set<string>();

  const push = (v: FeedVideo, source: YoutubeUpNextItem["source"]) => {
    if (exclude.has(v.videoId) || seen.has(v.videoId)) return;
    seen.add(v.videoId);
    results.push({ ...v, source });
  };

  for (const plId of ieltsPlaylistIds.slice(0, 4)) {
    const items = await getPlaylistItems(plId, 15);
    for (const v of items) {
      push(v, "ielts_playlist");
      if (results.length >= limit) return results;
    }
  }

  if (opts.channelId?.trim()) {
    const same = await getChannelRecentVideos(opts.channelId.trim(), 12);
    for (const v of same) {
      push(v, "same_channel");
      if (results.length >= limit) return results;
    }
  }

  for (const cid of followedIds.slice(0, 6)) {
    if (cid === opts.channelId?.trim()) continue;
    const items = await getChannelRecentVideos(cid, 5);
    for (const v of items) {
      push(v, "followed_channel");
      if (results.length >= limit) return results;
    }
  }

  return results.slice(0, limit);
}
