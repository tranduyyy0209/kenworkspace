import { createOpenAI } from "@/lib/openai-client";
import {
  OPENAI_TTS_ARTICLE_CHUNK_MAX,
  OPENAI_TTS_MODEL,
  OPENAI_TTS_SPEED,
  OPENAI_TTS_VOICE,
} from "@/lib/openai-tts-config";

export type OpenAiTtsOptions = {
  model?: string;
  voice?: string;
  speed?: number;
  /** Hard cap on input length (OpenAI max is 4096). */
  maxInputChars?: number;
};

export async function synthesizeOpenAiSpeechMp3(
  text: string,
  opts?: OpenAiTtsOptions,
): Promise<Buffer> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OpenAI API key not configured");
  }
  const maxInput = opts?.maxInputChars ?? OPENAI_TTS_ARTICLE_CHUNK_MAX;
  const openai = createOpenAI({ apiKey });
  const speech = await openai.audio.speech.create({
    model: opts?.model ?? OPENAI_TTS_MODEL,
    voice: opts?.voice ?? OPENAI_TTS_VOICE,
    input: text.slice(0, maxInput),
    response_format: "mp3",
    speed: opts?.speed ?? OPENAI_TTS_SPEED,
  });
  return Buffer.from(await speech.arrayBuffer());
}
