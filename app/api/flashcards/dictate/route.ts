import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  assertOpenAiBudget,
  estimateWhisperCostUsd,
  isOpenAiBudgetExceededError,
  openAiBudgetErrorResponse,
  recordWhisperUsage,
} from "@/lib/openai-usage-budget";
import { estimateDurationFromAudioBytes } from "@/lib/ielts-speaking-fluency";
import {
  flashcardDictateWhisperPrompt,
  refineFlashcardDictateTranscript,
} from "@/lib/flashcard-speech-dictate-server";

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Dictation unavailable (missing API key)" },
      { status: 503 },
    );
  }

  try {
    const form = await req.formData();
    const file = form.get("audio");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Missing audio" }, { status: 400 });
    }

    const targetWord =
      typeof form.get("targetWord") === "string"
        ? (form.get("targetWord") as string).trim()
        : "";

    const buffer = Buffer.from(await file.arrayBuffer());
    const durationSec = estimateDurationFromAudioBytes(buffer.length);
    await assertOpenAiBudget(req, estimateWhisperCostUsd(durationSec));

    const openai = createOpenAI({ apiKey });
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      language: "en",
      response_format: "json",
      prompt: flashcardDictateWhisperPrompt(targetWord || undefined),
    });
    void recordWhisperUsage(durationSec);

    const raw = (transcription.text ?? "").trim();
    if (raw.length < 2) {
      return NextResponse.json(
        { error: "No speech detected. Speak a bit longer and try again." },
        { status: 400 },
      );
    }

    let text = raw;
    if (raw.length >= 8) {
      try {
        text = await refineFlashcardDictateTranscript(
          openai,
          raw,
          targetWord || undefined,
        );
      } catch (refineErr) {
        console.error("flashcard dictate refine error:", refineErr);
        text = raw;
      }
    }

    text = text.trim();
    if (!text) {
      return NextResponse.json(
        { error: "No speech detected. Speak a bit longer and try again." },
        { status: 400 },
      );
    }

    return NextResponse.json({ text });
  } catch (err) {
    if (isOpenAiBudgetExceededError(err)) {
      return NextResponse.json(openAiBudgetErrorResponse(err), { status: 429 });
    }
    console.error("flashcard dictate error:", err);
    return NextResponse.json(
      { error: "Could not transcribe audio. Try again." },
      { status: 500 },
    );
  }
}
