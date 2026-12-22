import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import {
  buildTopicGenerateSystemPrompt,
  buildTopicQuestionsPrompt,
  buildTopicVocabPrompt,
  maxTokensForTopicGenerate,
  parseGeneratedQuestions,
  parseGeneratedVocab,
  speakingTopicGenerateRequestSchema,
} from "@/lib/speaking-topic-generate-api";

function topicGenerateModel(): string {
  return (
    process.env.OPENAI_SPEAKING_TOPIC_GENERATE_MODEL ||
    process.env.OPENAI_SPEAKING_MISSIONS_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = speakingTopicGenerateRequestSchema.safeParse(body);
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
  const userPrompt =
    parsed.data.action === "questions"
      ? buildTopicQuestionsPrompt(parsed.data.topicName, locale)
      : buildTopicVocabPrompt(
          parsed.data.topicName,
          locale,
          parsed.data.existingVocab ?? [],
        );

  const openai = createOpenAI({ apiKey });

  try {
    const response = await openai.chat.completions.create({
      model: topicGenerateModel(),
      temperature: 0.55,
      messages: [
        { role: "system", content: buildTopicGenerateSystemPrompt() },
        { role: "user", content: userPrompt },
      ],
      response_format: { type: "json_object" },
      max_tokens: maxTokensForTopicGenerate(parsed.data.action),
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) {
      return NextResponse.json({ error: "Empty AI response" }, { status: 502 });
    }

    if (parsed.data.action === "questions") {
      const questions = parseGeneratedQuestions(raw);
      if (!questions?.length) {
        return NextResponse.json(
          { error: "Could not parse questions" },
          { status: 502 },
        );
      }
      return NextResponse.json({ ok: true, questions });
    }

    const items = parseGeneratedVocab(raw);
    if (!items?.length) {
      return NextResponse.json(
        { error: "Could not parse vocabulary" },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, items });
  } catch (e) {
    console.error("ielts-speaking/topic-generate", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
