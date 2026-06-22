import { NextRequest, NextResponse } from "next/server";
import {
  fetchGoogleTranslateTtsMp3,
  normalizeGoogleTtsLang,
} from "@/lib/google-tts-server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_CHARS = 200;

export async function GET(req: NextRequest) {
  const text = req.nextUrl.searchParams.get("text")?.trim() ?? "";
  const lang = normalizeGoogleTtsLang(
    req.nextUrl.searchParams.get("lang")?.trim() || "en",
  );

  if (!text) {
    return NextResponse.json({ error: "Missing text" }, { status: 400 });
  }
  if (text.length > MAX_CHARS) {
    return NextResponse.json(
      { error: `Text too long (max ${MAX_CHARS} characters)` },
      { status: 400 },
    );
  }

  try {
    const buffer = await fetchGoogleTranslateTtsMp3(text, lang);
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "google_tts_failed";
    console.error("google-tts", msg);
    return NextResponse.json(
      { error: "Could not fetch Google voice audio" },
      { status: 502 },
    );
  }
}
