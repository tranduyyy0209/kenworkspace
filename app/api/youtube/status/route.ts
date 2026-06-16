import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  getYoutubeApiKey,
  probeYoutubeApiKey,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

export const dynamic = "force-dynamic";

/** GET /api/youtube/status — auth-only: is the server key present and working? */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const key = getYoutubeApiKey();
  if (!key) {
    return NextResponse.json({
      configured: false,
      probeOk: false,
      error: YOUTUBE_KEY_MISSING_MESSAGE,
    });
  }

  const probe = await probeYoutubeApiKey(key);
  return NextResponse.json({
    configured: true,
    probeOk: probe.ok,
    error: probe.ok ? undefined : probe.error,
  });
}
