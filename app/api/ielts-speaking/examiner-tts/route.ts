import { NextResponse } from "next/server";
import { z } from "zod";
import { OPENAI_TTS_MODEL, OPENAI_TTS_VOICE, openAiTtsEnabled } from "@/lib/openai-tts-config";
import {
  assertOpenAiBudget,
  estimateTtsCostUsd,
  isOpenAiAccessDeniedError,
  isOpenAiBudgetExceededError,
  openAiAccessDeniedErrorResponse,
  openAiBudgetErrorResponse,
  recordTtsUsage,
} from "@/lib/openai-usage-budget";
import { synthesizeOpenAiSpeechMp3 } from "@/lib/openai-tts-server";
import { isValidOpenAiTtsVoice } from "@/lib/tts-voice-preference";

export async function GET() {
  return NextResponse.json({
    available: openAiTtsEnabled(),
  });
}

const bodySchema = z.object({
  text: z.string().min(1).max(4000),
  voice: z.string().optional(),
});

export async function POST(req: Request) {
  if (!openAiTtsEnabled()) {
    return NextResponse.json(
      { error: "Examiner voice: paid OpenAI voice is turned off (OPENAI_TTS_ENABLED)." },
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
    const voice =
      parsed.data.voice && isValidOpenAiTtsVoice(parsed.data.voice)
        ? parsed.data.voice
        : OPENAI_TTS_VOICE;
    const text = parsed.data.text.slice(0, 4000);
    await assertOpenAiBudget(req, estimateTtsCostUsd(text.length, OPENAI_TTS_MODEL));
    const buffer = await synthesizeOpenAiSpeechMp3(text, { voice });
    void recordTtsUsage(text.length, OPENAI_TTS_MODEL);
    return NextResponse.json({
      audioBase64: buffer.toString("base64"),
      contentType: "audio/mpeg",
    });
  } catch (err) {
    if (isOpenAiAccessDeniedError(err)) {
      return NextResponse.json(openAiAccessDeniedErrorResponse(), { status: 403 });
    }
    if (isOpenAiBudgetExceededError(err)) {
      return NextResponse.json(openAiBudgetErrorResponse(err), { status: 429 });
    }
    console.error("examiner-tts", err);
    return NextResponse.json(
      { error: "Could not synthesize examiner speech" },
      { status: 500 },
    );
  }
}
