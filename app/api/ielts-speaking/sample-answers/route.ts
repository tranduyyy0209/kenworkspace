import { NextResponse } from "next/server";
import OpenAI from "openai";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import {
  buildSampleAnswersBatchPrompt,
  buildSampleAnswersOnePrompt,
  buildSampleAnswersSystemPrompt,
  filterSamplesByMinWords,
  maxTokensForBatch,
  maxTokensForOne,
  parseSampleAnswerOne,
  parseSampleAnswersBatch,
  speakingSampleAnswersRequestSchema,
} from "@/lib/speaking-sample-answers-api";

function sampleAnswersModel(): string {
  return (
    process.env.OPENAI_SPEAKING_SAMPLE_ANSWERS_MODEL ||
    process.env.OPENAI_SPEAKING_MISSIONS_MODEL ||
    process.env.OPENAI_MODEL ||
    "gpt-4o-mini"
  );
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = speakingSampleAnswersRequestSchema.safeParse(body);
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

  const part = parsed.data.part as SpeakingPart;
  const openai = new OpenAI({ apiKey });
  const isBatch = parsed.data.action === "generate_batch";
  const userPrompt = isBatch
    ? buildSampleAnswersBatchPrompt(parsed.data)
    : buildSampleAnswersOnePrompt(parsed.data);
  const maxTokens = isBatch ? maxTokensForBatch(part) : maxTokensForOne(part);

  async function runOnce(extraUserNote?: string) {
    const response = await openai.chat.completions.create({
      model: sampleAnswersModel(),
      temperature: isBatch ? 0.6 : 0.7,
      messages: [
        { role: "system", content: buildSampleAnswersSystemPrompt(part) },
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
      let samples = parseSampleAnswersBatch(raw, part) ?? [];
      samples = filterSamplesByMinWords(samples, part);
      if (samples.length < 3) {
        raw = await runOnce(
          part === "2"
            ? "Previous answers were too short. Each Part 2 sample MUST be 110–150 words, 8–12 sentences, with 2–3 sentences per segment. Rewrite all 5."
            : "Previous answers were too short. Rewrite with more detail.",
        );
        if (raw) {
          const retry = parseSampleAnswersBatch(raw, part) ?? [];
          samples = filterSamplesByMinWords(retry, part);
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

    let sample = parseSampleAnswerOne(raw, part);
    if (sample && !filterSamplesByMinWords([sample], part).length) {
      raw = await runOnce(
        part === "2"
          ? "Answer was too short. Write 110–150 words, 8–12 sentences, with 2–3 sentences in EACH of the 4 segments. Do NOT use only one sentence per segment."
          : "Answer was too short. Add more detail.",
      );
      if (raw) sample = parseSampleAnswerOne(raw, part);
    }
    if (sample && parsed.data.tag) {
      sample.tag = parsed.data.tag;
    }
    if (!sample || filterSamplesByMinWords([sample], part).length === 0) {
      return NextResponse.json(
        { error: "Could not parse sample" },
        { status: 502 },
      );
    }
    sample.id = `sample-${Date.now()}`;
    return NextResponse.json({ ok: true, sample });
  } catch (e) {
    console.error("ielts-speaking/sample-answers", e);
    return NextResponse.json({ error: "Generation failed" }, { status: 500 });
  }
}
