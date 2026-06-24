import { NextRequest, NextResponse } from "next/server";
import { azureTtsAvailable, fetchAzureTtsMp3 } from "@/lib/azure-tts-server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_CHARS = 800;

const ALLOWED_VOICES = new Set([
  "en-US-JennyNeural",
  "en-US-AriaNeural",
  "en-US-GuyNeural",
  "en-US-ChristopherNeural",
]);

export async function GET() {
  return NextResponse.json({ available: azureTtsAvailable() });
}

export async function POST(req: NextRequest) {
  let body: { text?: string; voice?: string };
  try {
    body = (await req.json()) as { text?: string; voice?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const text = (body.text ?? "").trim();
  const voice = ALLOWED_VOICES.has(body.voice ?? "")
    ? (body.voice ?? "en-US-JennyNeural")
    : "en-US-JennyNeural";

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
    const buffer = await fetchAzureTtsMp3(text, voice);
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "azure_tts_failed";
    console.error("azure-tts", msg);
    return NextResponse.json(
      { error: "Could not synthesize audio" },
      { status: 502 },
    );
  }
}
