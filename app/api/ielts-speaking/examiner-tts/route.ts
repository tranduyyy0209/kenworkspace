import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

export async function GET() {
  return NextResponse.json({
    available: Boolean(process.env.OPENAI_API_KEY?.trim()),
  });
}

const bodySchema = z.object({
  text: z.string().min(1).max(4000),
});

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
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

  const openai = new OpenAI({ apiKey });

  try {
    const speech = await openai.audio.speech.create({
      model: "tts-1",
      voice: "nova",
      input: parsed.data.text.slice(0, 4000),
      response_format: "mp3",
    });

    const buffer = Buffer.from(await speech.arrayBuffer());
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
