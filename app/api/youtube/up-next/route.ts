import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { fetchYoutubeUpNext } from "@/lib/youtube-up-next";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const videoId = searchParams.get("videoId")?.trim();
  if (!videoId) {
    return NextResponse.json({ error: "videoId required" }, { status: 400 });
  }

  const channelId = searchParams.get("channelId");
  const limit = Math.min(Number(searchParams.get("limit") ?? "12"), 20);

  try {
    const items = await fetchYoutubeUpNext({
      userId: user.id,
      videoId,
      channelId,
      limit,
    });
    return NextResponse.json(items);
  } catch (e) {
    console.error("[youtube/up-next]", e);
    return NextResponse.json({ error: "Failed to load suggestions." }, { status: 502 });
  }
}
