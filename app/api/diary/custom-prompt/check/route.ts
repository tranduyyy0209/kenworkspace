import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

function checkModel(): string {
  return (
    process.env.OPENAI_DIARY_CHECK_MODEL?.trim() ||
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o"
  );
}

const bodySchema = z.object({
  questions: z.array(z.string().max(200)).min(1).max(5),
  text: z.string().min(1).max(8000),
});

const responseSchema = z.object({
  answered: z.array(z.boolean()),
});

const SYSTEM_PROMPT = `You check whether a diary entry has addressed a list of guiding sub-questions.
Output only valid JSON.`;

function buildUserPrompt(questions: string[], text: string): string {
  const numbered = questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
  return `Diary text:
"""
${text}
"""

Guiding sub-questions:
${numbered}

For each sub-question, decide if the diary text already addresses it — even partially or implicitly. Return a boolean array, same length and order as the sub-questions.

Respond ONLY with valid JSON:
{
  "answered": [true, false, ...]
}`;
}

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

  try {
    const resp = await openai.chat.completions.create({
      model: checkModel(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(body.questions, body.text) },
      ],
      response_format: { type: "json_object" },
      temperature: 0,
      max_tokens: 200,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(JSON.parse(json));

    const answered = body.questions.map((_, i) => parsed.answered[i] === true);
    return NextResponse.json({ answered });
  } catch (e) {
    console.error("diary custom-prompt check", e);
    return NextResponse.json({ error: "Check failed" }, { status: 500 });
  }
}
