import { NextRequest, NextResponse } from "next/server";
import {
  extractStoryboardSpecFromHtml,
  parseYoutubeStoryboardSpec,
} from "@/lib/youtube-storyboard";

export const runtime = "nodejs";

const VIDEO_ID_RE = /^[\w-]{11}$/;

export async function GET(req: NextRequest) {
  const videoId = req.nextUrl.searchParams.get("videoId")?.trim() ?? "";
  if (!VIDEO_ID_RE.test(videoId)) {
    return NextResponse.json({ error: "Invalid videoId" }, { status: 400 });
  }

  try {
    const res = await fetch(
      `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
          "Accept-Language": "en-US,en;q=0.9",
        },
        next: { revalidate: 3600 },
      },
    );
    if (!res.ok) {
      return NextResponse.json({ error: "YouTube fetch failed" }, { status: 502 });
    }
    const html = await res.text();
    const spec = extractStoryboardSpecFromHtml(html);
    if (!spec) {
      return NextResponse.json({ error: "No storyboard" }, { status: 404 });
    }
    const levels = parseYoutubeStoryboardSpec(spec);
    if (levels.length === 0) {
      return NextResponse.json({ error: "Unparsed storyboard" }, { status: 404 });
    }
    return NextResponse.json({ spec, levels });
  } catch {
    return NextResponse.json({ error: "Storyboard error" }, { status: 500 });
  }
}
