import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { generateWritingTopicPromptsReady } from "@/lib/writing-topic-generate-openai";
import { writingTopicGenerateRequestSchema } from "@/lib/writing-topic-generate-api";

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = writingTopicGenerateRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "AI not configured" }, { status: 503 });
  }

  const locale = parsed.data.locale ?? "en";
  const openai = createOpenAI({ apiKey });

  try {
    const prompts = await generateWritingTopicPromptsReady(
      openai,
      parsed.data.topicName,
      locale,
    );
    if (!prompts?.length) {
      return NextResponse.json(
        { error: "Could not parse prompts" },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, prompts });
  } catch (e) {
    console.error("ielts-writing/topic-generate", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
