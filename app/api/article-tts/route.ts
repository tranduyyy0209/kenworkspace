import { NextResponse } from "next/server";
import { z } from "zod";
import {
  OPENAI_TTS_ARTICLE_CHUNK_MAX,
  OPENAI_TTS_ARTICLE_MODEL,
  OPENAI_TTS_ARTICLE_SPEED,
  OPENAI_TTS_VOICE,
} from "@/lib/openai-tts-config";
import { synthesizeOpenAiSpeechMp3 } from "@/lib/openai-tts-server";
import { isValidOpenAiTtsVoice } from "@/lib/tts-voice-preference";

export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({
    available: Boolean(process.env.OPENAI_API_KEY?.trim()),
  });
}

const bodySchema = z.object({
  text: z.string().min(1).max(OPENAI_TTS_ARTICLE_CHUNK_MAX + 50),
  voice: z.string().optional(),
});

function ttsErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    const msg = err.message.trim();
    if (/timeout|timed out|ETIMEDOUT/i.test(msg)) {
      return "Article audio timed out — try Retry";
    }
    if (/rate limit|429/i.test(msg)) {
      return "Article audio rate limited — wait a moment and Retry";
    }
    return msg.slice(0, 200);
  }
  return "Could not synthesize article audio";
}

export async function POST(req: Request) {
  if (!process.env.OPENAI_API_KEY?.trim()) {
    return NextResponse.json(
      { error: "Article audio unavailable (missing API key)" },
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
    return NextResponse.json(
      {
        error: `Text too long (max ${OPENAI_TTS_ARTICLE_CHUNK_MAX} characters per chunk)`,
      },
      { status: 400 },
    );
  }

  try {
    const voice =
      parsed.data.voice && isValidOpenAiTtsVoice(parsed.data.voice)
        ? parsed.data.voice
        : OPENAI_TTS_VOICE;
    const buffer = await synthesizeOpenAiSpeechMp3(parsed.data.text, {
      model: OPENAI_TTS_ARTICLE_MODEL,
      voice,
      speed: OPENAI_TTS_ARTICLE_SPEED,
      maxInputChars: OPENAI_TTS_ARTICLE_CHUNK_MAX,
    });
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    console.error("article-tts", err);
    return NextResponse.json(
      { error: ttsErrorMessage(err) },
      { status: 500 },
    );
  }
}
