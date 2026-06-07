import { NextResponse } from "next/server";
import { z } from "zod";
import { synthesizeOpenAiSpeechMp3 } from "@/lib/openai-tts-server";

export async function GET() {
  return NextResponse.json({
    available: Boolean(process.env.OPENAI_API_KEY?.trim()),
  });
}

const bodySchema = z.object({
  text: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    return NextResponse.json(
      { error: "Examiner voice unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const buffer = await synthesizeOpenAiSpeechMp3(parsed.data.text);
    return NextResponse.json({
      audioBase64: buffer.toString("base64"),
      contentType: "audio/mpeg",
    });
  } catch (err) {
    console.error("examiner-tts", err);
    return NextResponse.json(
      { error: "Could not synthesize examiner speech" },
      { status: 500 },
    );
  }
}
