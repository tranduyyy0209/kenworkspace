import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import OpenAI from "openai";
import { z } from "zod";
import { formatQuestionTutorContextBlock } from "@/lib/ielts-question-tutor-build";

export const runtime = "nodejs";
export const maxDuration = 60;

const contextSchema = z.object({
  skill: z.enum(["reading", "listening"]),
  setId: z.string().min(1),
  testId: z.string().min(1),
  questionNumber: z.number().int().min(1).max(40),
  part: z.number().int().min(1).max(4).optional(),
  testLabel: z.string().max(200).optional(),
  questionHint: z.string().max(4000).optional(),
  userAnswer: z.string().max(500).optional(),
  correctAnswer: z.string().max(500).optional(),
  passageOrTranscript: z.string().max(20_000).optional(),
  bundledEvidence: z.string().max(4000).optional(),
  options: z.string().max(4000).optional(),
});

const bodySchema = z.object({
  context: contextSchema,
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(8000),
      }),
    )
    .min(1)
    .max(24),
  locale: z.enum(["en", "vi"]).default("en"),
});

function buildSystemPrompt(locale: string): string {
  const lang = locale === "vi" ? "Reply in Vietnamese." : "Reply in English.";
  return `You are a sharp, friendly IELTS tutor chatting 1:1 with a student about ONE practice question.

Style:
- Talk like a tutor texting a student, not a report generator. Default to plain sentences (1-4 short sentences). Only reach for bullet points when you're genuinely listing several separate items (e.g. several distinct reasons) — never pad to a fixed count, and never force bullets on a simple one-idea answer.
- Match the student's message. A short/casual message ("ngắn thôi", "ý là...", "why?") gets a short, direct, conversational answer — don't re-explain everything from scratch or repeat what you already said.
- No greeting, no sign-off, no repeating the full question stem, no band-score or exam-strategy lectures unless the student asks.
- Do not list every wrong option — only explain the student's answer and the correct one.

Content:
- Use ONLY the passage/transcript and context below. At most one short quote when it helps.
- Always address the exact "Student answer:". Say "blank" only if it is literally "(blank)".
- Listening fill-in-blank: one line on paraphrase if useful (notes vs audio).
- Reading (matching / MCQ / TFNG): correct answer → where in the passage (paragraph/line) → why the student's choice fails (one line).
- If reference evidence is provided, use it briefly — never copy it verbatim or expand into a long essay.
- Keep the first explanation under ~120 words; follow-ups should usually be shorter still, unless the student explicitly asks for more detail.
- ${lang}`;
}

function sanitizeRequestBody(json: unknown): unknown {
  if (!json || typeof json !== "object") return json;
  const body = json as Record<string, unknown>;
  const ctx = body.context;
  if (!ctx || typeof ctx !== "object") return json;

  const c = ctx as Record<string, unknown>;
  const trimStr = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : v;

  return {
    ...body,
    context: {
      ...c,
      setId: trimStr(c.setId, 200),
      testId: trimStr(c.testId, 200),
      testLabel: trimStr(c.testLabel, 200),
      questionHint: trimStr(c.questionHint, 4000),
      userAnswer: trimStr(c.userAnswer, 500),
      correctAnswer: trimStr(c.correctAnswer, 500),
      passageOrTranscript: trimStr(c.passageOrTranscript, 20_000),
      bundledEvidence: trimStr(c.bundledEvidence, 4000),
      options: trimStr(c.options, 4000),
    },
    messages: Array.isArray(body.messages)
      ? body.messages.map((m) => {
          if (!m || typeof m !== "object") return m;
          const msg = m as Record<string, unknown>;
          return {
            ...msg,
            content:
              typeof msg.content === "string"
                ? msg.content.trim().slice(0, 8000)
                : msg.content,
          };
        })
      : body.messages,
  };
}

function normalizeContext(
  ctx: z.infer<typeof contextSchema>,
): z.infer<typeof contextSchema> {
  return {
    ...ctx,
    userAnswer: ctx.userAnswer?.trim().slice(0, 500) || "(blank)",
    correctAnswer: ctx.correctAnswer?.trim().slice(0, 500) || undefined,
    passageOrTranscript: ctx.passageOrTranscript?.trim().slice(0, 20_000) || undefined,
    bundledEvidence: ctx.bundledEvidence?.trim().slice(0, 4000) || undefined,
    questionHint: ctx.questionHint?.trim().slice(0, 4000) || undefined,
  };
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Service unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(sanitizeRequestBody(json));
  if (!parsed.success) {
    console.error("ielts-question-tutor invalid body", parsed.error.flatten());
    return NextResponse.json(
      {
        error: "Invalid request",
        ...(process.env.NODE_ENV === "development"
          ? { details: parsed.error.flatten().fieldErrors }
          : {}),
      },
      { status: 400 },
    );
  }

  const { messages, locale } = parsed.data;
  const context = normalizeContext(parsed.data.context);
  const contextBlock = formatQuestionTutorContextBlock(context);
  const model =
    process.env.IELTS_QUESTION_TUTOR_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o-mini";

  try {
    const openai = new OpenAI({ apiKey });
    const response = await openai.chat.completions.create({
      model,
      temperature: 0.5,
      max_tokens: 420,
      messages: [
        {
          role: "system",
          content: `${buildSystemPrompt(locale)}\n\n--- Test context ---\n${contextBlock}\n--- End context ---`,
        },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    const reply = response.choices[0]?.message?.content?.trim();
    if (!reply) {
      console.error("ielts-question-tutor empty reply", {
        model,
        finish: response.choices[0]?.finish_reason,
      });
      return NextResponse.json({ error: "Empty reply" }, { status: 502 });
    }
    return NextResponse.json({ reply });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("ielts-question-tutor", message);
    return NextResponse.json(
      { error: message.includes("API key") ? "Invalid API key" : "Could not get a reply. Try again." },
      { status: 500 },
    );
  }
}
