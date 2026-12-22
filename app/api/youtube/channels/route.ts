import { NextResponse } from "next/server";
import { memoDeletePrefix } from "@/lib/server-memo";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { getYoutubeApiKey, YOUTUBE_KEY_MISSING_MESSAGE } from "@/lib/youtube-api-key";
import { resolveYoutubeChannel } from "@/lib/youtube-channel-resolve";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data, error } = await supabaseForUserData()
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
  // Following list changed: rebuild the cached feed / live / up-next.
  memoDeletePrefix(`yt:u:${user.id}:`);

  if (!getYoutubeApiKey())
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });

  let body: { query?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (!body.query?.trim())
    return NextResponse.json({ error: "query is required" }, { status: 400 });

  const resolved = await resolveYoutubeChannel(body.query);
  if (!resolved.ok) {
    return NextResponse.json({ error: resolved.error }, { status: resolved.status });
  }
  const info = resolved.info;

  const { error } = await supabaseForUserData().from("youtube_channels").upsert(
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
  // Following list changed: rebuild the cached feed / live / up-next.
  memoDeletePrefix(`yt:u:${user.id}:`);

  const { searchParams } = new URL(req.url);
  const channelId = searchParams.get("channelId");
  if (!channelId) return NextResponse.json({ error: "channelId required" }, { status: 400 });

  const { error } = await supabaseForUserData()
    .from("youtube_channels")
    .delete()
    .eq("user_id", user.id)
    .eq("channel_id", channelId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
