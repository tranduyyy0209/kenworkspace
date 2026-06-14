import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  getYoutubeApiKey,
  parseYoutubeGoogleApiError,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

async function resolveChannelInfo(
  query: string,
  apiKey: string,
): Promise<
  | { ok: true; info: { channelId: string; title: string; thumbnail: string; handle: string } }
  | { ok: false; error: string; status: number }
> {
  let lookup = query.trim();
  const urlMatch = lookup.match(/youtube\.com\/(?:@|channel\/)([^/?&#]+)/);
  if (urlMatch) lookup = urlMatch[1];

  const isChannelId = /^UC[\w-]{22}$/.test(lookup);
  const handle = lookup.startsWith("@") ? lookup.slice(1) : lookup;

  const params = new URLSearchParams({ part: "snippet,contentDetails", key: apiKey });
  if (isChannelId) {
    params.set("id", lookup);
  } else {
    params.set("forHandle", handle);
  }

  const res = await fetch(`https://www.googleapis.com/youtube/v3/channels?${params}`);
  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      error: parseYoutubeGoogleApiError(text, res.status),
      status: 502,
    };
  }

  let json: {
    items?: Array<{
      id: string;
      snippet: {
        title: string;
        thumbnails?: { default?: { url?: string } };
        customUrl?: string;
      };
    }>;
  };
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    return { ok: false, error: "Invalid JSON from YouTube API", status: 502 };
  }

  const item = json?.items?.[0];
  if (!item) {
    return { ok: false, error: "Channel not found", status: 404 };
  }

  return {
    ok: true,
    info: {
      channelId: item.id,
      title: item.snippet.title,
      thumbnail: item.snippet.thumbnails?.default?.url ?? "",
      handle: item.snippet.customUrl ?? "",
    },
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabaseServer
    .from("youtube_channels")
    .select("channel_id,title,thumbnail,handle,added_at")
    .eq("user_id", user.id)
    .order("added_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data ?? []);
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const YT_KEY = getYoutubeApiKey();
  if (!YT_KEY)
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  let body: { query?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.query?.trim())
    return NextResponse.json({ error: "query is required" }, { status: 400 });

  const resolved = await resolveChannelInfo(body.query, YT_KEY);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const info = resolved.info;

  const { error } = await supabaseServer.from("youtube_channels").upsert(
    {
      user_id: user.id,
      channel_id: info.channelId,
      title: info.title,
      thumbnail: info.thumbnail,
      handle: info.handle,
    },
    { onConflict: "user_id,channel_id" },
  );

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(info);
}

export async function DELETE(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");
  if (!channelId) return NextResponse.json({ error: "channelId required" }, { status: 400 });

  const { error } = await supabaseServer
    .from("youtube_channels")
    .delete()
    .eq("user_id", user.id)
    .eq("channel_id", channelId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
