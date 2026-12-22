import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { isWritingSampleBand65Quality } from "@/lib/writing-sample-answers";
import {
  buildWritingSampleAnswersBatchPrompt,
  buildWritingSampleAnswersOnePrompt,
  buildWritingSampleAnswersSystemPrompt,
  filterWritingSamplesByMinWords,
  maxTokensForWritingBatch,
  maxTokensForWritingOne,
  parseWritingSampleAnswerOne,
  parseWritingSampleAnswersBatch,
  writingBand65RetryNote,
  writingSampleAnswersRequestSchema,
} from "@/lib/writing-sample-answers-api";

function sampleAnswersModel(): string {
  return (
    process.env.OPENAI_WRITING_SAMPLE_ANSWERS_MODEL ||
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

  const parsed = writingSampleAnswersRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "AI not configured" },
      { status: 503 },
    );
  }

  const task = parsed.data.task as 1 | 2;
  const openai = createOpenAI({ apiKey });
  const isBatch = parsed.data.action === "generate_batch";
  const userPrompt = isBatch
    ? buildWritingSampleAnswersBatchPrompt(parsed.data)
    : buildWritingSampleAnswersOnePrompt(parsed.data);
  const maxTokens = isBatch
    ? maxTokensForWritingBatch(task)
    : maxTokensForWritingOne(task);

  async function runOnce(extraUserNote?: string) {
    const response = await openai.chat.completions.create({
      model: sampleAnswersModel(),
      temperature: isBatch ? 0.6 : 0.7,
      messages: [
        { role: "system", content: buildWritingSampleAnswersSystemPrompt(task) },
        {
          role: "user",
          content: extraUserNote
            ? `${userPrompt}\n\nIMPORTANT: ${extraUserNote}`
            : userPrompt,
        },
      ],
      response_format: { type: "json_object" },
      max_tokens: maxTokens,
    });
    return response.choices[0]?.message?.content?.trim();
  }

  try {
    let raw = await runOnce();
    if (!raw) {
      return NextResponse.json({ error: "Empty AI response" }, { status: 502 });
    }

    if (isBatch) {
      let samples = parseWritingSampleAnswersBatch(raw, task) ?? [];
      samples = filterWritingSamplesByMinWords(samples, task);
      if (samples.length < 3) {
        raw = await runOnce(writingBand65RetryNote(task));
        if (raw) {
          const retry = parseWritingSampleAnswersBatch(raw, task) ?? [];
          samples = filterWritingSamplesByMinWords(retry, task);
        }
      }
      if (!samples.length) {
        return NextResponse.json(
          { error: "Could not parse samples" },
          { status: 502 },
        );
      }
      return NextResponse.json({ ok: true, samples });
    }

    let sample = parseWritingSampleAnswerOne(raw, task);
    if (sample && !isWritingSampleBand65Quality(sample, task)) {
      raw = await runOnce(writingBand65RetryNote(task));
      if (raw) sample = parseWritingSampleAnswerOne(raw, task);
    }
    if (sample && parsed.data.tag) {
      sample.tag = parsed.data.tag;
    }
    if (!sample || !isWritingSampleBand65Quality(sample, task)) {
      return NextResponse.json(
        { error: "Could not parse sample" },
        { status: 502 },
      );
    }
    sample.id = `sample-${Date.now()}`;
    return NextResponse.json({ ok: true, sample });
  } catch (e) {
    console.error("ielts-writing/sample-answers", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
