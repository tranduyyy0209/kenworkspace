import { NextResponse } from "next/server";
import OpenAI from "openai";
import { isBadDiaryDictationResult } from "@/lib/diary-dictation-guard";
import { getAuthUser } from "@/lib/get-auth-user";
import { estimateDurationFromAudioBytes } from "@/lib/ielts-speaking-fluency";
import {
  assertOpenAiBudget,
  estimateWhisperCostUsd,
  isOpenAiBudgetExceededError,
  openAiBudgetErrorResponse,
  recordWhisperUsage,
} from "@/lib/openai-usage-budget";

const REFINE_MODEL =
  process.env.DIARY_DICTATE_REFINE_MODEL?.trim() ||
  process.env.IELTS_SPEAK_REFINE_MODEL?.trim() ||
  process.env.OPENAI_MODEL?.trim() ||
  "gpt-4.1-mini";

async function refineDiaryTranscript(openai: OpenAI, raw: string): Promise<string> {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (process.env.DIARY_DICTATE_SKIP_REFINE === "1") return trimmed;

  const completion = await openai.chat.completions.create({
    model: REFINE_MODEL,
    temperature: 0.15,
    max_tokens: 2000,
    messages: [
      {
        role: "system",
        content: `You clean up automatic speech-to-text for a personal English diary. The writer spoke aloud in English.

=== MUST FOLLOW ===
1) KEEP THEIR VOICE: Same ideas, order, and rough length. Do NOT add sentences, facts, or opinions they did not say. Do NOT rewrite into polished essay English.

2) "FRIENDLY" CLEANUP (this is a diary, not an exam):
   - Remove filler sounds/words: um, uh, erm, ah, "like" when clearly filler, repeated false starts.
   - Fix obvious ASR/spelling mistakes (wrong homophones, merged words, clear mishearings).
   - Smooth duplicated stutters ("I I went" → "I went") when the intent is obvious.
   - Add light punctuation so it reads naturally.

3) DO NOT OVER-CORRECT:
   - Keep informal diary tone (gonna, kinda, haha, run-ons if readable).
   - Do not "upgrade" vocabulary or fix grammar they likely meant to keep casual.
   - Do not remove emotional wording or shorten into a summary.

Output: English only. Plain text paragraphs. No quotes wrapping everything, no preamble, no bullet notes.

If the transcript is empty, only noise, or you cannot hear real words, output exactly an empty string. Never invent diary text or say there is "no diary entry".`,
      },
      {
        role: "user",
        content: `Noisy diary voice transcript:\n\n${trimmed}`,
      },
    ],
  });

  const out = completion.choices[0]?.message?.content?.trim();
  return out && out.length > 0 ? out : trimmed;
}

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

    const buffer = Buffer.from(await file.arrayBuffer());
    const durationSec = estimateDurationFromAudioBytes(buffer.length);
    await assertOpenAiBudget(req, estimateWhisperCostUsd(durationSec));

    const openai = new OpenAI({ apiKey });
    const transcription = await openai.audio.transcriptions.create({
      file,
      model: "whisper-1",
      language: "en",
      response_format: "json",
      prompt:
        "Personal diary entry. The writer speaks informal English aloud for their journal.",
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
    if (raw.length >= 8 && process.env.DIARY_DICTATE_SKIP_REFINE !== "1") {
      try {
        text = await refineDiaryTranscript(openai, raw);
      } catch (refineErr) {
        console.error("diary dictate refine error:", refineErr);
        text = raw;
      }
    }

    text = text.trim();
    if (isBadDiaryDictationResult(text, raw)) {
      if (!isBadDiaryDictationResult(raw, raw)) {
        text = raw;
      } else {
        return NextResponse.json(
          { error: "No speech detected. Speak a bit longer and try again." },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({ text });
  } catch (err) {
    if (isOpenAiBudgetExceededError(err)) {
      return NextResponse.json(openAiBudgetErrorResponse(err), { status: 429 });
    }
    console.error("diary dictate error:", err);
    return NextResponse.json(
      { error: "Could not transcribe audio. Try again." },
      { status: 500 },
    );
  }
}
