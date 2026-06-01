import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";

const schema = z.object({
  selectedText: z.string().min(1).max(2000),
  context: z.string().max(10000).optional(),
  contextType: z.enum(["writing-task1", "writing-task2", "speaking"]),
  locale: z.enum(["en", "vi"]).default("en"),
});

function buildSystemPrompt(contextType: string, locale: string): string {
  const typeLabel =
    contextType === "speaking"
      ? "IELTS Speaking answer"
      : `IELTS Writing ${contextType === "writing-task1" ? "Task 1" : "Task 2"} essay`;
  const langInstruction =
    locale === "vi" ? "Reply in Vietnamese." : "Reply in English.";
  return `You are an experienced IELTS examiner giving inline feedback. The user has selected a specific portion of their ${typeLabel}. Give a concise, actionable comment (2-4 sentences) about just that selected text. Focus on: grammar accuracy, vocabulary range, coherence/cohesion, and naturalness. Be specific and constructive. ${langInstruction} Return valid JSON: {"comment": "..."}`;
}

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Service unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { selectedText, context, contextType, locale } = parsed.data;

  const typeLabel =
    contextType === "speaking"
      ? "IELTS Speaking answer"
      : `IELTS Writing ${contextType === "writing-task1" ? "Task 1" : "Task 2"} essay`;

  const userText = context
    ? `Full ${typeLabel}:\n${context}\n\nSelected text the user is asking about:\n"${selectedText}"`
    : `Selected text:\n"${selectedText}"`;

  try {
    const openai = new OpenAI({ apiKey });
    const response = await openai.chat.completions.create({
      model:
        process.env.OPENAI_INLINE_REVIEW_MODEL ||
        process.env.OPENAI_MODEL ||
        "gpt-4o-mini",
      temperature: 0.3,
      messages: [
        { role: "system", content: buildSystemPrompt(contextType, locale) },
        { role: "user", content: userText },
      ],
      response_format: { type: "json_object" },
      max_tokens: 512,
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) throw new Error("empty_response");

    const result = JSON.parse(raw) as { comment?: string };
    if (!result.comment) throw new Error("no_comment_field");

    return NextResponse.json({ comment: result.comment });
  } catch (err) {
    console.error("ielts-inline-review", err);
    return NextResponse.json(
      { error: "Could not generate inline review. Try again." },
      { status: 500 },
    );
  }
}
