import OpenAI from "openai";
import {
  OPENAI_TTS_MODEL,
  OPENAI_TTS_SPEED,
  OPENAI_TTS_VOICE,
} from "@/lib/openai-tts-config";

export async function synthesizeOpenAiSpeechMp3(text: string): Promise<Buffer> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OpenAI API key not configured");
  }
  const openai = new OpenAI({ apiKey });
  const speech = await openai.audio.speech.create({
    model: OPENAI_TTS_MODEL,
    voice: OPENAI_TTS_VOICE,
    input: text.slice(0, 4000),
    response_format: "mp3",
    speed: OPENAI_TTS_SPEED,
  });
  return Buffer.from(await speech.arrayBuffer());
}
