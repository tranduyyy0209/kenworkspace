import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import {
  buildTask1GuideSentenceSystemPrompt,
  buildTask1GuideSentenceUserPrompt,
  parseTask1GuideSentenceFeedback,
  task1GuideSentenceRequestSchema,
} from "@/lib/writing-task1-guide-sentence-feedback";
import {
  buildTask2GuideSystemPrompt,
  buildTask2GuideUserPrompt,
  parseTask2GuideIdeas,
  parseTask2GuideSectionFeedback,
  task2GuideRequestSchema,
} from "@/lib/writing-task2-guide-section-feedback";

function guideModel(): string {
  return (
    process.env.OPENAI_WRITING_GUIDE_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "AI guide unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = task2GuideRequestSchema.safeParse(body);
  const parsedT1 = task1GuideSentenceRequestSchema.safeParse(body);

  if (!parsedT1.success && !parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

    if (parsedT1.success) {
      const locale = parsedT1.data.locale ?? "en";
      const openai = new OpenAI({ apiKey });
      try {
        const req = parsedT1.data;
        const userText = buildTask1GuideSentenceUserPrompt(req);
        const userContent:
          | string
          | OpenAI.Chat.Completions.ChatCompletionContentPart[] = req.imageUrl
          ? [
              {
                type: "text",
                text: `${userText}\n\nThe chart/diagram is attached. Check data accuracy in the student sentence against the image.`,
              },
              {
                type: "image_url",
                image_url: { url: req.imageUrl, detail: "high" },
              },
            ]
          : userText;
        const response = await openai.chat.completions.create({
          model: guideModel(),
          temperature: 0.35,
          messages: [
            {
              role: "system",
              content: buildTask1GuideSentenceSystemPrompt(locale),
            },
            { role: "user", content: userContent },
          ],
          response_format: { type: "json_object" },
          max_tokens: 900,
        });

      const raw = response.choices[0]?.message?.content?.trim();
      if (!raw) {
        return NextResponse.json({ error: "empty_response" }, { status: 502 });
      }

      return NextResponse.json({
        ok: true,
        feedback: parseTask1GuideSentenceFeedback(raw),
      });
    } catch (e) {
      console.error("ielts-writing-guide task1", e);
      return NextResponse.json({ error: "guide_failed" }, { status: 500 });
    }
  }

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const locale = parsed.data.locale ?? "en";
  const openai = new OpenAI({ apiKey });

  try {
    const task2Req = parsed.data;
    const response = await openai.chat.completions.create({
      model: guideModel(),
      temperature: 0.4,
      messages: [
        { role: "system", content: buildTask2GuideSystemPrompt(locale) },
        { role: "user", content: buildTask2GuideUserPrompt(task2Req) },
      ],
      response_format: { type: "json_object" },
      max_tokens: 1200,
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) {
      return NextResponse.json({ error: "empty_response" }, { status: 502 });
    }

    if (task2Req.action === "suggest_ideas") {
      return NextResponse.json({
        ok: true,
        ideas: parseTask2GuideIdeas(raw),
      });
    }

    const feedback = parseTask2GuideSectionFeedback(raw);
    return NextResponse.json({ ok: true, feedback });
  } catch (e) {
    console.error("ielts-writing-guide", e);
    return NextResponse.json({ error: "guide_failed" }, { status: 500 });
  }
}
