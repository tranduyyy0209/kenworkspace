import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  fetchYoutubeTranscript,
  mergeTranscriptSegments,
} from "@/lib/youtube-transcript";

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const videoId = new URL(req.url).searchParams.get("videoId")?.trim();
  if (!videoId) {
    return NextResponse.json({ error: "videoId required" }, { status: 400 });
  }

  try {
    const raw = await fetchYoutubeTranscript(videoId);
    if (!raw) {
      return NextResponse.json(
        { error: "No English captions available for this video." },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ...raw,
      segments: mergeTranscriptSegments(raw.segments),
    });
  } catch (e) {
    console.error("[youtube/transcript]", e);
    return NextResponse.json(
      { error: "Failed to load transcript." },
      { status: 502 },
    );
  }
}
