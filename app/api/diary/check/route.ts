import { NextResponse } from "next/server";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

function checkModel(): string {
  return (
    process.env.OPENAI_DIARY_CHECK_MODEL?.trim() ||
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o"
  );
}

const bodySchema = z.object({
  text: z.string().min(1).max(8000),
});

const correctionSchema = z.object({
  original: z.string().max(200),
  corrected: z.string().max(200),
  type: z.enum([
    "spelling",
    "grammar",
    "punctuation",
    "word_choice",
    "sentence_structure",
  ]),
  explanation: z.string().max(200),
});

const responseSchema = z.object({
  status: z.enum(["clean", "minor", "major"]),
  headline: z.string().max(120),
  overall: z.string().max(600),
  corrections: z.array(correctionSchema).max(20),
  spelling: z.string().max(400).optional().default(""),
  grammar: z.string().max(500).optional().default(""),
  punctuation: z.string().max(400).optional().default(""),
  word_choice: z.string().max(400).optional().default(""),
});

function coerceField(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (item && typeof item === "object" && "text" in item) {
          const t = (item as { text?: unknown }).text;
          return typeof t === "string" ? t.trim() : "";
        }
        return "";
      })
      .filter(Boolean)
      .join(" · ");
  }
  return "";
}

function preprocessJson(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const o = raw as Record<string, unknown>;
  return {
    ...o,
    spelling: coerceField(o.spelling),
    grammar: coerceField(o.grammar),
    punctuation: coerceField(o.punctuation),
    word_choice: coerceField(o.word_choice),
    overall: coerceField(o.overall),
  };
}

const SYSTEM_PROMPT = `You are an extremely strict English grammar and spelling checker — as precise and thorough as Grammarly Premium.
Your job is to find EVERY error in the text. Do not skip anything, even in informal writing.
Output only valid JSON. Never rewrite the entire entry.`;

function buildUserPrompt(text: string): string {
  return `Check the following English text extremely strictly — catch EVERY error like Grammarly Premium would.

Text:
"""
${text}
"""

Check ALL of these categories exhaustively:

1. **Spelling** — every misspelled word, typo, wrong homophone (there/their/they're, its/it's, your/you're, etc.)
2. **Grammar** — including:
   - Subject-verb agreement ("she go" → "she goes")
   - Tense consistency and incorrect tense use
   - Missing or incorrect articles (a/an/the/∅)
   - Wrong prepositions ("interested on" → "interested in")
   - Pronoun reference errors and pronoun-antecedent agreement
   - Dangling/misplaced modifiers
   - Sentence fragments (missing subject or verb)
   - Run-on sentences and comma splices
   - Incorrect use of "do/make", "say/tell", and other common collocations
   - "I" must always be capitalized
   - Incorrect comparative/superlative forms
3. **Punctuation** — missing commas (before coordinating conjunctions, after introductory clauses), wrong or missing apostrophes in contractions and possessives, incorrect use of semicolons/colons, missing periods
4. **Word choice** — wrong word ("borrow" vs "lend", "affect" vs "effect"), awkward phrasing that changes meaning, false friends
5. **Sentence structure** — overly convoluted sentences that obscure meaning, parallelism errors

Rules:
- Be STRICT: flag informal errors too ("dont" → "don't", "i " → "I ")
- "original" MUST be an exact verbatim phrase from the text (short — max ~8 words)
- "corrected" is the fixed replacement for that exact phrase only
- "explanation" is 1 concise sentence explaining WHY it is wrong (e.g., "Missing apostrophe in contraction." / "Wrong tense — should be past simple." / "Article required before a singular countable noun.")
- status: "clean" = no errors; "minor" = 1–4 errors; "major" = 5+ errors
- Up to 20 corrections if warranted
- summary fields (spelling/grammar/punctuation/word_choice): brief 1-sentence category summary, empty string if none
- overall: 2–4 sentence friendly note on clarity and accuracy — this is a personal diary, not an exam

Respond ONLY with valid JSON:
{
  "status": "clean" | "minor" | "major",
  "headline": "≤14 words summary",
  "overall": "2-4 sentence overall assessment",
  "spelling": "summary or empty string",
  "grammar": "summary or empty string",
  "punctuation": "summary or empty string",
  "word_choice": "summary or empty string",
  "corrections": [
    {
      "original": "exact phrase from text",
      "corrected": "fixed phrase",
      "type": "spelling" | "grammar" | "punctuation" | "word_choice" | "sentence_structure",
      "explanation": "one concise reason"
    }
  ]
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

  const text = body.text.trim();

  try {
    const resp = await openai.chat.completions.create({
      model: checkModel(),
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: buildUserPrompt(text) },
      ],
      response_format: { type: "json_object" },
      temperature: 0.15,
      max_tokens: 2000,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(preprocessJson(JSON.parse(json)));

    return NextResponse.json({
      status: parsed.status,
      headline: parsed.headline,
      overall: parsed.overall,
      spelling: parsed.spelling,
      grammar: parsed.grammar,
      punctuation: parsed.punctuation,
      word_choice: parsed.word_choice,
      corrections: parsed.corrections.map((c) => ({
        original: c.original,
        corrected: c.corrected,
        type: c.type,
        explanation: c.explanation,
      })),
    });
  } catch (e) {
    console.error("diary check", e);
    const msg =
      e && typeof e === "object" && "status" in e
        ? `Check failed (${String((e as { status?: number }).status)})`
        : e instanceof Error && e.message.includes("JSON")
          ? "Check failed (invalid AI response)"
          : "Check failed";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
