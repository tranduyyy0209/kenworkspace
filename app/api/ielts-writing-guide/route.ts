import { NextResponse } from "next/server";
import OpenAI from "openai";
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
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const locale = parsed.data.locale ?? "en";
  const openai = new OpenAI({ apiKey });

  try {
    const response = await openai.chat.completions.create({
      model: guideModel(),
      temperature: 0.4,
      messages: [
        { role: "system", content: buildTask2GuideSystemPrompt(locale) },
        { role: "user", content: buildTask2GuideUserPrompt(parsed.data) },
      ],
      response_format: { type: "json_object" },
      max_tokens: 1200,
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) {
      return NextResponse.json({ error: "empty_response" }, { status: 502 });
    }

    if (parsed.data.action === "suggest_ideas") {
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
