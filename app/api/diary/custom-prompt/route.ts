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
  topic: z.string().min(2).max(200),
});

const responseSchema = z.object({
  questions: z.array(z.string().max(200)).min(1).max(5),
  vocab: z.array(z.string().max(60)).min(1).max(10),
});

const SYSTEM_PROMPT = `You help an IELTS candidate (target Band 6) practice Writing and Speaking by turning a short diary topic into a writing guide.
Output only valid JSON.`;

function buildUserPrompt(topic: string): string {
  return `The user is a Band 6 IELTS candidate practicing Writing/Speaking through a personal diary entry about this topic:
"""
${topic}
"""

Do two things:
1. Break it into 3-5 short guiding sub-questions the user should try to cover while writing (things to think about or answer, not exam questions — casual, personal-diary tone).
2. Suggest 6-10 natural English collocations (2-3 word combinations a real speaker uses together — verb+noun, adjective+noun, phrasal verb+preposition, etc.) relevant to this topic, pitched at IELTS Band 6 level.

Strict rules for the collocations list:
- Prioritize common, natural collocations over single words (e.g. "move on from something", "keep in touch", "hold onto a memory", "come to terms with" — NOT rare/academic single words like "nostalgia", "yearn", "bittersweet").
- Band 6 level: clear, natural, everyday-to-intermediate register. Avoid literary, obscure, or overly formal/academic vocabulary a Band 6 candidate would not naturally produce.
- Each item should be usable directly in a sentence about this topic.

Respond ONLY with valid JSON:
{
  "questions": ["short guiding question", ...],
  "vocab": ["collocation or short phrase", ...]
}`;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Generation unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const topic = body.topic.trim();

  try {
    const resp = await openai.chat.completions.create({
      model: checkModel(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(topic) },
      ],
      response_format: { type: "json_object" },
      temperature: 0.6,
      max_tokens: 600,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(JSON.parse(json));

    return NextResponse.json({
      questions: parsed.questions,
      vocab: parsed.vocab,
    });
  } catch (e) {
    console.error("diary custom-prompt", e);
    const msg =
      e && typeof e === "object" && "status" in e
        ? `Generation failed (${String((e as { status?: number }).status)})`
        : e instanceof Error && e.message.includes("JSON")
          ? "Generation failed (invalid AI response)"
          : "Generation failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
