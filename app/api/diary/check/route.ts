import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  buildDiaryPart2FeedbackExtraPrompt,
  estimateDiarySpeakingDurationSec,
} from "@/lib/diary-speaking-check";
import { speakingBandsLookUniformlyScored } from "@/lib/ielts-speaking-feedback";
import { scoreSpeakingAnswer } from "@/lib/ielts-speaking-score-answer";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const bodySchema = z.object({
  text: z.string().min(1).max(8000),
  question: z.string().min(3).max(8000),
  questionId: z.string().min(1).max(120),
  topicName: z.string().max(200).optional(),
  locale: z.enum(["en", "vi"]).optional(),
});

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const text = body.text.trim();
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const locale = body.locale ?? "en";

  try {
    const scored = await scoreSpeakingAnswer(openai, {
      questionId: body.questionId,
      question: body.question.trim(),
      part: "2",
      topicName: body.topicName,
      transcript: text,
      locale,
      durationSec: estimateDiarySpeakingDurationSec(wordCount),
      persist: false,
      writtenDiary: true,
      extraSystemPrompt: buildDiaryPart2FeedbackExtraPrompt(locale),
    });

    const uniformBands = speakingBandsLookUniformlyScored(
      scored.feedback.criteria,
    );

    return NextResponse.json({
      feedback: scored.feedback,
      fluency: scored.fluency,
      uniformBands,
      part: "2" as const,
    });
  } catch (e) {
    console.error("diary check (speaking)", e);
    const msg =
      e instanceof Error && e.message === "transcript_required"
        ? "Nothing to score yet."
        : "Check failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
