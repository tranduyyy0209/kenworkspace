import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  fetchYoutubeTranscript,
  mergeTranscriptSegments,
  type YoutubeTranscriptResult,
} from "@/lib/youtube-transcript";
import {
  fetchSupadataTranscript,
  isSupadataConfigured,
  SupadataError,
} from "@/lib/youtube-transcript-supadata";
import { getStoredTranscript, storeTranscript } from "@/lib/youtube-transcript-store";

/**
 * GET /api/youtube/transcript?videoId=
 *
 * Stored copy first, then YouTube directly (works from home IPs), then
 * Supadata (YouTube refuses captions to datacenter servers like Netlify).
 * A transcript found once is stored for every later open.
 */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const videoId = new URL(req.url).searchParams.get("videoId")?.trim();
  if (!videoId) {
    return NextResponse.json({ error: "videoId required" }, { status: 400 });
  }

  const stored = await getStoredTranscript(videoId);
  if (stored) return NextResponse.json(stored);

  let found: YoutubeTranscriptResult | null = null;
  let source: "youtube" | "supadata" = "youtube";
  try {
    found = await fetchYoutubeTranscript(videoId, { timeoutMs: 6_000, maxClientAttempts: 2 });
  } catch (e) {
    console.warn("[youtube/transcript] direct fetch failed:", e instanceof Error ? e.message : e);
  }

  if (!found && isSupadataConfigured()) {
    try {
      found = await fetchSupadataTranscript(videoId);
      source = "supadata";
    } catch (e) {
      console.error("[youtube/transcript] supadata", e);
      const limited = e instanceof SupadataError && (e.status === 402 || e.status === 429);
      return NextResponse.json(
        {
          error: limited
            ? "Transcript service limit reached for this month. Try again later."
            : "Failed to load transcript.",
        },
        { status: limited ? 503 : 502 },
      );
    }
  }

  if (!found) {
    return NextResponse.json(
      {
        error: isSupadataConfigured()
          ? "No English captions available for this video."
          : "YouTube blocked the transcript for this server. Add SUPADATA_API_KEY to load it.",
      },
      { status: 404 },
    );
  }

  const result: YoutubeTranscriptResult = { ...found, segments: mergeTranscriptSegments(found.segments) };
  await storeTranscript(videoId, result, source);
  return NextResponse.json(result);
}
