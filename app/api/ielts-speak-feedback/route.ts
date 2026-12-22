import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import {
  speakingBandsLookUniformlyScored,
  speakingFeedbackRequestSchema,
} from "@/lib/ielts-speaking-feedback";
import { scoreSpeakingAnswer } from "@/lib/ielts-speaking-score-answer";

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Speaking feedback unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = speakingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    audioPath: audioPathIn,
    questionId,
    question,
    part,
    topicName,
    transcript: transcriptIn,
    locale = "en",
    durationSec: durationSecIn,
  } = parsed.data;

  const openai = createOpenAI({ apiKey });

  try {
    if (!audioPathIn?.trim() && !transcriptIn?.trim()) {
      return NextResponse.json(
        { error: "Transcript required when audio is not stored" },
        { status: 400 },
      );
    }

    const scored = await scoreSpeakingAnswer(openai, {
      questionId,
      question,
      part,
      topicName,
      transcript: transcriptIn,
      audioPath: audioPathIn,
      locale,
      durationSec: durationSecIn,
      persist: true,
    });

    const uniformBands = speakingBandsLookUniformlyScored(
      scored.feedback.criteria,
    );

    return NextResponse.json({
      feedback: scored.feedback,
      transcript: scored.transcript,
      fluency: scored.fluency,
      shareId: scored.shareId,
      audioPath: scored.audioPath,
      uniformBands,
    });
  } catch (err) {
    console.error("ielts-speak-feedback error:", err);
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("download") || msg.includes("storage")) {
      return NextResponse.json(
        { error: "Could not load recording. Record again." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { error: "Could not generate speaking feedback. Try again." },
      { status: 500 },
    );
  }
}
