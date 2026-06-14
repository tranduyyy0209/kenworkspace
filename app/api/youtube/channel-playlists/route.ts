import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

export type ChannelPlaylistItem = {
  playlistId: string;
  title: string;
  thumbnail: string;
  videoCount: number;
  updatedAt: string;
};

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY)
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");
  if (!channelId) return NextResponse.json({ error: "channelId required" }, { status: 400 });

  const params = new URLSearchParams({
    part: "snippet,contentDetails",
    channelId,
    maxResults: "50",
    key: YT_KEY,
  });

  const res = await fetch(`https://www.googleapis.com/youtube/v3/playlists?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return NextResponse.json(
      { error: parseYoutubeGoogleApiError(text, res.status) },
      { status: 502 },
    );
  }

  const json = JSON.parse(text) as { items?: Array<Record<string, unknown>> };
  const items: ChannelPlaylistItem[] = (json?.items ?? []).map(
    (item: Record<string, unknown>) => {
      const snippet = item.snippet as Record<string, unknown>;
      const contentDetails = item.contentDetails as Record<string, unknown>;
      const thumbnails = snippet.thumbnails as Record<string, { url: string }>;
      return {
        playlistId: item.id as string,
        title: snippet.title as string,
        thumbnail: thumbnails?.medium?.url ?? thumbnails?.default?.url ?? "",
        videoCount: (contentDetails?.itemCount as number) ?? 0,
        updatedAt: (snippet.publishedAt as string) ?? "",
      };
    },
  );

  return NextResponse.json(items);
}
