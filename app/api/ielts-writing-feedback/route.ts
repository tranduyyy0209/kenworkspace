import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import {
  buildWritingFeedbackRescorePrompt,
  buildWritingFeedbackSystemPrompt,
  buildWritingFeedbackUserText,
  essayPlainTextFromHtml,
  minWordsForWritingFeedback,
  parseWritingFeedbackJson,
  writingBandsLookUniformlyScored,
  writingFeedbackRequestSchema,
  writingFeedbackWordCount,
  type WritingFeedbackResult,
} from "@/lib/ielts-writing-feedback";

export const maxDuration = 60;

/** Stronger model reduces “everything is 6.0” clustering (mini is prone to that). */
function feedbackModel(): string {
  const candidates = [
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim(),
    process.env.OPENAI_VISION_MODEL?.trim(),
    process.env.OPENAI_MODEL?.trim(),
    "gpt-4o",
  ];
  for (const m of candidates) {
    if (m && !/audio|realtime/i.test(m)) return m;
  }
  return "gpt-4o";
}

async function requestWritingFeedback(
  openai: OpenAI,
  task: 1 | 2,
  locale: "en" | "vi",
  userContent: string | OpenAI.Chat.Completions.ChatCompletionContentPart[],
  extraSystem?: string,
): Promise<WritingFeedbackResult> {
  const system = extraSystem
    ? `${buildWritingFeedbackSystemPrompt(task, locale)}\n\n${extraSystem}`
    : buildWritingFeedbackSystemPrompt(task, locale);

  const response = await openai.chat.completions.create({
    model: feedbackModel(),
    temperature: 0.35,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userContent },
    ],
    response_format: { type: "json_object" },
    max_tokens: 4500,
  });

  const choice = response.choices[0];
  if (!choice?.message?.content?.trim()) throw new Error("empty_response");
  if (choice.finish_reason === "length") throw new Error("response_truncated");
  return parseWritingFeedbackJson(choice.message.content.trim());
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

  const openai = new OpenAI({ apiKey });
  const system = buildWritingFeedbackSystemPrompt(task, locale);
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
    let feedback = await requestWritingFeedback(
      openai,
      task,
      locale,
      userContent,
    );

    let bandsRescored = false;
    if (writingBandsLookUniformlyScored(feedback.criteria)) {
      try {
        const rescored = await requestWritingFeedback(
          openai,
          task,
          locale,
          `${typeof userContent === "string" ? userContent : userText}\n\n---\nPrevious JSON (adjust bands only):\n${JSON.stringify(feedback)}`,
          buildWritingFeedbackRescorePrompt(locale),
        );
        if (!writingBandsLookUniformlyScored(rescored.criteria)) {
          feedback = rescored;
          bandsRescored = true;
        }
      } catch {
        /* keep first pass */
      }
    }

    const uniformBands = writingBandsLookUniformlyScored(feedback.criteria);

    return NextResponse.json({
      task,
      wordCount: words,
      feedback,
      usedImage: task === 1 && Boolean(imageUrl),
      uniformBands,
      bandsRescored,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("ielts-writing-feedback", task, message);

    if (task === 1 && imageUrl && message.toLowerCase().includes("image")) {
      try {
        const fallback = await openai.chat.completions.create({
          model: feedbackModel(),
          temperature: 0.2,
          messages: [
            { role: "system", content: system },
            {
              role: "user",
              content: `${userText}\n\n(Image could not be loaded — judge Task Achievement from the prompt text only, and mention that visual accuracy could not be verified.)`,
            },
          ],
          response_format: { type: "json_object" },
          max_tokens: 2500,
        });
        const raw = fallback.choices[0]?.message?.content?.trim();
        if (!raw) throw err;
        const feedback = parseWritingFeedbackJson(raw);
        return NextResponse.json({
          task,
          wordCount: words,
          feedback,
          usedImage: false,
          imageFallback: true,
        });
      } catch {
        /* fall through */
      }
    }

    return NextResponse.json(
      { error: "Could not generate feedback. Try again." },
      { status: 500 },
    );
  }
}
