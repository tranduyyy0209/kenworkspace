import { NextResponse } from "next/server";
import { z } from "zod";
import {
  OPENAI_TTS_ARTICLE_CHUNK_MAX,
  OPENAI_TTS_ARTICLE_MODEL,
  OPENAI_TTS_ARTICLE_SPEED,
  OPENAI_TTS_VOICE,
  openAiTtsEnabled,
} from "@/lib/openai-tts-config";
import {
  assertOpenAiBudget,
  estimateTtsCostUsd,
  isOpenAiAccessDeniedError,
  isOpenAiBudgetExceededError,
  openAiAccessDeniedErrorResponse,
  openAiBudgetErrorResponse,
  recordTtsUsage,
} from "@/lib/openai-usage-budget";
import {
  readOpenAiTtsDiskCache,
  writeOpenAiTtsDiskCache,
} from "@/lib/openai-tts-disk-cache";
import { synthesizeOpenAiSpeechMp3 } from "@/lib/openai-tts-server";
import { isValidOpenAiTtsVoice } from "@/lib/tts-voice-preference";

export const maxDuration = 60;

export async function GET() {
  return NextResponse.json({
    available: openAiTtsEnabled(),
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
    if (
      /insufficient_quota|exceeded your current quota|check your plan and billing details/i.test(
        msg,
      )
    ) {
      // Include an explicit token so the client can fail fast.
      return `insufficient_quota: ${msg.slice(0, 180)}`;
    }
    if (/rate limit|429/i.test(msg)) {
      return "Article audio rate limited — wait a moment and Retry";
    }
    return msg.slice(0, 200);
  }
  return "Could not synthesize article audio";
}

export async function POST(req: Request) {
  if (!openAiTtsEnabled()) {
    return NextResponse.json(
      { error: "Article audio: paid OpenAI voice is turned off (OPENAI_TTS_ENABLED)." },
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
    const text = parsed.data.text.slice(0, OPENAI_TTS_ARTICLE_CHUNK_MAX);
    const ttsOpts = {
      model: OPENAI_TTS_ARTICLE_MODEL,
      voice,
      speed: OPENAI_TTS_ARTICLE_SPEED,
      maxInputChars: OPENAI_TTS_ARTICLE_CHUNK_MAX,
    };
    const cacheKey = {
      text,
      voice,
      model: OPENAI_TTS_ARTICLE_MODEL,
      speed: OPENAI_TTS_ARTICLE_SPEED,
    };
    const cached = await readOpenAiTtsDiskCache(cacheKey);
    let buffer: Buffer;
    if (cached) {
      buffer = cached;
    } else {
      await assertOpenAiBudget(
        req,
        estimateTtsCostUsd(text.length, OPENAI_TTS_ARTICLE_MODEL),
      );
      buffer = await synthesizeOpenAiSpeechMp3(text, ttsOpts);
      void recordTtsUsage(text.length, OPENAI_TTS_ARTICLE_MODEL);
      void writeOpenAiTtsDiskCache(cacheKey, buffer);
    }
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (err) {
    if (isOpenAiAccessDeniedError(err)) {
      return NextResponse.json(openAiAccessDeniedErrorResponse(), { status: 403 });
    }
    if (isOpenAiBudgetExceededError(err)) {
      return NextResponse.json(openAiBudgetErrorResponse(err), { status: 429 });
    }
    console.error("article-tts", err);
    const anyErr = err as { status?: number; code?: string; error?: { code?: string } };
    const status = typeof anyErr?.status === "number" ? anyErr.status : null;
    const code = (anyErr?.code ?? anyErr?.error?.code ?? null) as string | null;
    if (status === 429 || code === "insufficient_quota") {
      return NextResponse.json({ error: ttsErrorMessage(err) }, { status: 429 });
    }
    return NextResponse.json({ error: ttsErrorMessage(err) }, { status: 500 });
  }
}
