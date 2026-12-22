import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  passageText: z.string().max(20_000).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(30),
  locale: z.enum(["en", "vi"]).default("en"),
});

const SYSTEM_PROMPT = `You are a concise IELTS reading tutor. The student is reviewing an IELTS Academic reading passage provided below.

Help them with:
- Vocabulary and paraphrase pairs (e.g. "suppress = reduce")
- Why a question answer is TRUE/FALSE/NOT GIVEN
- Grammar or sentence structure questions
- Any other passage-related question

Rules:
- Be concise: ≤150 words unless asked for more detail
- No greeting or sign-off
- Reply in English unless the student writes in Vietnamese
- Use ONLY the passage provided — do not invent information`;

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Service unavailable" }, { status: 503 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const { passageText, messages, locale } = parsed.data;
  const langNote = locale === "vi" ? "Reply in Vietnamese unless the student writes in English." : "Reply in English unless the student writes in Vietnamese.";
  const passageBlock = passageText?.trim()
    ? `\n\n--- PASSAGE ---\n${passageText.trim().slice(0, 18_000)}\n--- END PASSAGE ---`
    : "";

  const model =
    process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  try {
    const openai = createOpenAI({ apiKey });
    const response = await openai.chat.completions.create({
      model,
      temperature: 0.3,
      max_tokens: 500,
      messages: [
        {
          role: "system",
          content: `${SYSTEM_PROMPT}\n${langNote}${passageBlock}`,
        },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    const reply = response.choices[0]?.message?.content?.trim();
    if (!reply) {
      return NextResponse.json({ error: "Empty reply" }, { status: 502 });
    }
    return NextResponse.json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("passage-chat", message);
    return NextResponse.json({ error: "Could not get a reply. Try again." }, { status: 500 });
  }
}
