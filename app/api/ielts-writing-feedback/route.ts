import { NextResponse } from "next/server";
import { logWritingMistakes } from "@/lib/diary-mistakes/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import type OpenAI from "openai";
import { createOpenAI } from "@/lib/openai-client";
import {
  buildWritingFeedbackUserText,
  essayPlainTextFromHtml,
  minWordsForWritingFeedback,
  writingBandsLookUniformlyScored,
  writingFeedbackRequestSchema,
  writingFeedbackWordCount,
  type WritingFix,
} from "@/lib/ielts-writing-feedback";
import { requestWritingFeedback } from "@/lib/ielts-writing-score.server";

export const maxDuration = 60;

/** The mistakes go to the Mistake log. A failure never costs the learner the feedback. */
async function logMistakes(req: Request, fixes: WritingFix[] | undefined): Promise<number> {
  try {
    const learner = await getAuthUser(req);
    return learner && fixes?.length ? await logWritingMistakes(learner.id, fixes) : 0;
  } catch (e) {
    console.error("writing mistakes", e);
    return 0;
  }
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Grammar check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = writingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { task, prompt, imageUrl, essayHtml, locale = "en" } = parsed.data;
  const essay = essayPlainTextFromHtml(essayHtml);
  const words = writingFeedbackWordCount(essayHtml);
  const minWords = minWordsForWritingFeedback(task);

  if (words < minWords) {
    return NextResponse.json(
      {
        error: "essay_too_short",
        wordCount: words,
        minWords,
      },
      { status: 400 },
    );
  }

  const openai = createOpenAI({ apiKey });
  const userText = buildWritingFeedbackUserText(task, prompt, essay);

  let userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[] =
    userText;

  if (task === 1 && imageUrl) {
    userContent = [
      {
        type: "text",
        text: `${userText}\n\nThe chart/diagram for this task is attached. Base Task Achievement comments on what you see in the image.`,
      },
      {
        type: "image_url",
        image_url: { url: imageUrl, detail: "high" },
      },
    ];
  }

  try {
    const { feedback, bandsRescored } = await requestWritingFeedback(
      openai,
      task,
      locale,
      userContent,
      userText,
      essay,
    );

    const mistakesLogged = await logMistakes(req, feedback.fixes);
    const uniformBands = writingBandsLookUniformlyScored(feedback.criteria);

    return NextResponse.json({
      task,
      wordCount: words,
      feedback,
      usedImage: task === 1 && Boolean(imageUrl),
      uniformBands,
      bandsRescored,
      mistakesLogged,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("ielts-writing-feedback", task, message);

    if (task === 1 && imageUrl && message.toLowerCase().includes("image")) {
      try {
        const { feedback } = await requestWritingFeedback(
          openai,
          task,
          locale,
          `${userText}\n\n(Image could not be loaded — judge Task Achievement from the prompt text only, and mention that visual accuracy could not be verified.)`,
          userText,
          essay,
        );
        return NextResponse.json({
          task,
          wordCount: words,
          feedback,
          usedImage: false,
          imageFallback: true,
          mistakesLogged: await logMistakes(req, feedback.fixes),
        });
      } catch {
        /* fall through */
      }
    }

    return NextResponse.json(
      {
        error: "Could not generate feedback. Try again.",
        ...(process.env.NODE_ENV !== "production" ? { detail: message } : {}),
      },
      { status: 500 },
    );
  }
}
