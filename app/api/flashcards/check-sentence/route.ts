import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import type { SentenceCheckStatus } from "@/lib/flashcard-sentence-feedback";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const bodySchema = z.object({
  word: z.string().min(1).max(120),
  sentence: z.string().min(3).max(1200),
  definition: z.string().max(800).optional(),
});

const responseSchema = z.object({
  status: z.enum(["good", "minor", "wrong"]),
  headline: z.string().min(1).max(100),
  corrected: z.string().max(1200),
  tip: z.string().max(240),
});

function clampHeadline(s: string): string {
  const t = s.trim();
  if (t.length <= 100) return t;
  return `${t.slice(0, 99)}…`;
}

function clampTip(s: string): string {
  const t = s.trim();
  if (!t) return "";
  if (t.length <= 240) return t;
  return `${t.slice(0, 239)}…`;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Grammar check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const word = body.word.trim();
  const sentence = body.sentence.trim();
  const def = (body.definition ?? "").trim();

  const prompt = `You judge ONE learner practice sentence for vocabulary production. Be brief and direct — no encouragement, no paragraphs.

Target word/phrase: "${word}"
${def ? `Intended meaning: ${def.slice(0, 280)}` : ""}

Learner sentence:
"${sentence}"

Respond with ONLY valid JSON:
{
  "status": "good" | "minor" | "wrong",
  "headline": "max 12 words, brutal and specific",
  "corrected": "full natural sentence",
  "tip": "max 25 words, or empty string"
}

status rules:
- "good": word/phrase used naturally; no important errors.
- "minor": word usage OK but small grammar/spelling/punctuation fix.
- "wrong": wrong word sense, unnatural collocation, or word not used correctly.

headline examples (style only):
- good → "Natural usage"
- minor → "Comma after \\"Sorry\\""
- wrong → "\\"comprehensive\\" misused for a person"

corrected rules (important):
- If status is "good": copy the learner sentence unchanged (fix only obvious typos like dont→don't).
- If status is "minor": minimal edit only — fix articles/grammar/word form and keep the SAME length and ideas. Do NOT add new clauses, examples, or extra sentences the learner did not write.
- If status is "wrong": output a FULLY natural B2 sentence — fix vocabulary AND grammar (subjects, articles, tense, apostrophes). You may rephrase, but do not invent a long new story.
- For multi-sentence input: fix each part; preserve the learner's structure unless clearly broken.
- Keep the learner's intended meaning.

tip rules:
- If status is "good": use "" (empty string).
- If status is "minor" or "wrong": one short learning line — typical collocations or what the word pairs with (e.g. "comprehensive + list/plan/understanding, not + person"). No fluff.

Forbidden in headline: "Good job", "Keep practicing", "well done", multiple sentences.`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.15,
      max_tokens: 200,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = responseSchema.parse(JSON.parse(json));

    const status = parsed.status as SentenceCheckStatus;
    const corrected =
      parsed.corrected.trim() || (status === "good" ? sentence : sentence);
    const tip = status === "good" ? "" : clampTip(parsed.tip);

    return NextResponse.json({
      status,
      headline: clampHeadline(parsed.headline),
      corrected,
      tip,
      overallOk: status === "good",
    });
  } catch (e) {
    console.error("flashcards check-sentence", e);
    return NextResponse.json(
      { error: "Grammar check failed" },
      { status: 500 },
    );
  }
}
