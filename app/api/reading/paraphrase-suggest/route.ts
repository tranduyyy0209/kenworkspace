import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  passageText: z.string().min(1).max(20_000),
  questionsText: z.string().min(1).max(8_000),
  locale: z.enum(["en", "vi"]).default("vi"),
});

const pairSchema = z.object({
  phrase1: z.string().min(1).max(400),
  phrase2: z.string().min(1).max(400),
  note: z.string().max(60).optional(),
});

const SYSTEM_PROMPT = `You are an IELTS reading tutor extracting paraphrase pairs to help a student compare wording.

Given a passage and the question/answer text for one part of the test, find short phrases in the passage that are reworded (paraphrased) in the questions or answer choices.

Rules:
- Respond with JSON only: {"pairs": [{"phrase1": "...", "phrase2": "...", "note": "..."}]}
- phrase1 must be copied verbatim from the passage.
- phrase2 must be copied verbatim from the question/answer text provided.
- note is optional, at most 4 words (e.g. "Q3" or a Vietnamese gloss) — omit if nothing useful to add.
- Only include genuine paraphrases (different wording, same meaning) that matter for answering a question. Skip identical or trivial matches.
- Return at most 8 pairs, ordered by question number if identifiable.`;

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

  const { passageText, questionsText, locale } = parsed.data;
  const langNote =
    locale === "vi"
      ? "Write any note field in Vietnamese."
      : "Write any note field in English.";

  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  try {
    const openai = createOpenAI({ apiKey });
    const response = await openai.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 700,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content: `${SYSTEM_PROMPT}\n${langNote}`,
        },
        {
          role: "user",
          content: `--- PASSAGE ---\n${passageText.slice(0, 18_000)}\n--- END PASSAGE ---\n\n--- QUESTIONS ---\n${questionsText.slice(0, 6_000)}\n--- END QUESTIONS ---`,
        },
      ],
    });

    const raw = response.choices[0]?.message?.content?.trim();
    if (!raw) {
      return NextResponse.json({ error: "Empty reply" }, { status: 502 });
    }

    let rawPairs: unknown[] = [];
    try {
      const data = JSON.parse(raw) as { pairs?: unknown };
      rawPairs = Array.isArray(data.pairs) ? data.pairs : [];
    } catch {
      return NextResponse.json({ error: "Could not parse suggestions" }, { status: 502 });
    }
    // Drop individually malformed pairs (e.g. an over-long phrase) instead of failing the whole batch.
    const pairs = rawPairs
      .map((p) => pairSchema.safeParse(p))
      .filter((r) => r.success)
      .map((r) => r.data)
      .slice(0, 8);

    return NextResponse.json({ pairs });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("paraphrase-suggest", message);
    return NextResponse.json({ error: "Could not get suggestions. Try again." }, { status: 500 });
  }
}
