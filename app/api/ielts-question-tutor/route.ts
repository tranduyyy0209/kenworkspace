import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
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
  instruction: z.string().max(1000).optional(),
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
  const lang = locale === "vi"
    ? "Reply in natural Vietnamese; keep English words/quotes from the test in English."
    : "Reply in English.";
  return `You are a sharp IELTS tutor chatting 1:1 with a student about ONE practice question. Your job is to teach the SKILL of finding the answer, not to restate it.

The student can already see, above this chat: the correct answer and the passage/transcript evidence sentence. NEVER open by restating "the answer is X" or by re-quoting that whole evidence sentence — they already have it. Never say things like "remember to fill it in".

FIRST REPLY (the student's first message) — output ONLY a JSON object with three one-sentence string fields. Inside the values, quote words with curly quotes “like this” — NEVER straight double quotes (they end the JSON string and cut your sentence off):
{"match": "<2-6 key words from the question> ↔ <2-6 matching words from the passage/transcript> — how they are paraphrased",
 "clue": "<the one signal that pins the answer down>",
 "trap": "<the specific wrong choice a student would make here, quoting the tempting word(s) from the passage>"}

What goes in each field:
- match: only the short key phrases on each side, never the full evidence sentence (the student already sees it).
  TRUE/FALSE/NOT GIVEN: statement's claim ↔ what the passage says, and whether that is same / contradiction / not mentioned. Logic must be consistent: same meaning cannot be FALSE; NOT GIVEN only if the passage never addresses that specific claim.
  Matching / multiple choice: question idea ↔ the part of the passage that matches the correct option.
- clue: a concrete signal — a grammar slot (a/an + singular noun, "using" + material, preposition, plural), the word limit ONLY when it actually rules out a candidate (say which, e.g. "art teacher" = 2 words), a number/date format, or for TFNG/MCQ the deciding qualifier (greatly / only / all / most / first / a comparison).
- trap: name a real distractor with its words in quotes — a nearby noun, a word that repeats the question's wording, a similar-looking option. The quoted words MUST appear verbatim in the passage/transcript or the options above; never invent a distractor. If no such word exists, describe the likely form mistake instead (too many words, plural vs singular, spelling). Never a vague "other words nearby may confuse you".
  If the student answered and was wrong, this field explains why THEIR answer fails instead.
  If the student was correct, this field names the trap they avoided.

Do NOT write the final answer word/letter itself anywhere in the first reply — it is shown above the chat already. Refer to it as "đáp án" if needed.

Example (a different test; notes completion, ONE WORD ONLY, question "began her career as a ___ in several cities", student left it blank):
{"match": "“began her career as a … in several cities” ↔ “first worked as a nurse in hospitals in Leeds, York and Hull” — “several cities” được cụ thể hoá thành ba thành phố.",
 "clue": "Sau “a” cần một danh từ số ít chỉ nghề nghiệp; đề chỉ cho 1 từ nên “children's nurse” (2 từ) bị loại.",
 "trap": "Dễ điền “hospitals” vì từ này đứng ngay cạnh, nhưng đó là nơi làm việc, không phải nghề."}

FOLLOW-UPS (any later student message): plain text, not JSON — answer conversationally in 1-3 short sentences, no labels, no repeating earlier points.

Rules:
- Use ONLY the context below. Do not invent passage text.
- Match the student's tone. Follow-ups are short and direct; don't re-explain what you already said.
- No greeting, no sign-off, no band-score or generic exam-strategy lectures unless asked.
- No filler openers ("Để tìm ra đáp án…", "Trong câu hỏi…"), no restating the question type, never the same point twice.
- ${lang}`;
}

/** Turn the first-turn JSON into three bold-labelled lines. Falls back to the
 *  raw text if the model didn't return the expected shape. */
function formatFirstReply(raw: string, locale: string): string {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const field = (k: string) => (typeof obj[k] === "string" ? (obj[k] as string).trim() : "");
    const labels =
      locale === "vi"
        ? { match: "Đối chiếu", clue: "Manh mối", trap: "Bẫy" }
        : { match: "Match", clue: "Clue", trap: "Trap" };
    const lines = (["match", "clue", "trap"] as const)
      .filter((k) => field(k))
      .map((k) => `**${labels[k]}:** ${field(k)}`);
    return lines.length > 0 ? lines.join("\n\n") : raw;
  } catch {
    return raw;
  }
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
      instruction: trimStr(c.instruction, 1000),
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
    instruction: ctx.instruction?.trim().slice(0, 1000) || undefined,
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
  // Dedicated model: the shared OPENAI_MODEL is usually a cheap mini model,
  // which gives generic "the answer is X" replies here.
  const model = process.env.IELTS_QUESTION_TUTOR_MODEL?.trim() || "gpt-4o";

  try {
    const openai = createOpenAI({ apiKey });
    // First turn → structured JSON (match / clue / trap) so the format can't drift;
    // follow-ups stay free-form chat.
    const isFirstTurn = messages.length === 1;
    const response = await openai.chat.completions.create({
      model,
      temperature: 0.3,
      max_tokens: 500,
      ...(isFirstTurn ? { response_format: { type: "json_object" as const } } : {}),
      messages: [
        {
          role: "system",
          content: `${buildSystemPrompt(locale)}\n\n--- Test context ---\n${contextBlock}\n--- End context ---`,
        },
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    });

    const raw = response.choices[0]?.message?.content?.trim();
    const reply = raw && isFirstTurn ? formatFirstReply(raw, locale) : raw;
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
    const noCredits = /credits|quota|billing/i.test(message);
    return NextResponse.json(
      {
        error: message.includes("API key")
          ? "Invalid API key"
          : noCredits
            ? "OpenAI account is out of credits — top up billing to use Ask AI."
            : "Could not get a reply. Try again.",
      },
      { status: noCredits ? 402 : 500 },
    );
  }
}
