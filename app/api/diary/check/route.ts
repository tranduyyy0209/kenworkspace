import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const bodySchema = z.object({
  text: z.string().min(1).max(8000),
});

const highlightSchema = z.object({
  snippet: z.string().max(120),
  fix: z.string().max(120),
});

const responseSchema = z.object({
  status: z.enum(["good", "minor"]),
  headline: z.string().min(1).max(120),
  spelling: z.string().max(400),
  grammar: z.string().max(500),
  highlights: z.array(highlightSchema).max(8),
});

function clampField(s: string, max: number): string {
  const t = s.trim();
  if (!t) return "";
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

/** Model sometimes returns bullet lists as arrays — schema expects strings. */
function coerceDiaryNoteField(value: unknown): string {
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

function preprocessDiaryCheckJson(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const o = raw as Record<string, unknown>;
  return {
    ...o,
    spelling: coerceDiaryNoteField(o.spelling),
    grammar: coerceDiaryNoteField(o.grammar),
  };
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

  const prompt = `Review this informal English diary entry. The writer is practicing English in a messy, personal journal — keep their voice.

Diary text:
"""
${text}
"""

Respond with ONLY valid JSON:
{
  "status": "good" | "minor",
  "headline": "max 14 words — summary for the writer",
  "spelling": "string — short notes on typos/punctuation; use empty string if none (NOT a JSON array)",
  "grammar": "string — short notes on grammar; use empty string if none (NOT a JSON array)",
  "highlights": [{"snippet": "exact short phrase from the text", "fix": "corrected phrase only"}]
}

Rules:
- Focus on spelling/typos first, then clear grammar mistakes (subject-verb, articles, tense, "I wish I could still alive" → be alive).
- status "good": at most tiny optional fixes; informal OK (gonna, haha, run-ons if readable).
- status "minor": real spelling or grammar issues the writer should fix.
- highlights: max 5 items, only concrete typos/grammar; snippet must appear verbatim in the text; fix is the phrase only, NOT a full rewrite.
- Do NOT rewrite the whole entry. Do NOT criticize style, tone, or vocabulary choices.
- Do NOT flag intentional informal/casual wording unless it's a clear error.
- Empty spelling and grammar strings when clean.
- headline: specific, e.g. "Two spelling fixes" or "Mostly fine — one grammar note". No praise fluff.`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "system",
          content:
            "You review English diary entries. Output only valid JSON. Never rewrite the full entry.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.2,
      max_tokens: 500,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(
      preprocessDiaryCheckJson(JSON.parse(json)),
    );

    return NextResponse.json({
      status: parsed.status,
      headline: clampField(parsed.headline, 120),
      spelling: clampField(parsed.spelling, 400),
      grammar: clampField(parsed.grammar, 500),
      highlights: parsed.highlights.map((h) => ({
        snippet: clampField(h.snippet, 120),
        fix: clampField(h.fix, 120),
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
