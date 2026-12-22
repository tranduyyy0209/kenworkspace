import { NextResponse } from "next/server";
import { z } from "zod";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { headingDrillWithAnswer, pickHeadingDrill } from "@/lib/reading-headings-trainer.server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODEL = process.env.IELTS_HEADINGS_TRAINER_MODEL?.trim() || "gpt-4.1-mini";

/** GET ?done=id,id — a paragraph to practise (no answer in it). */
export async function GET(req: Request) {
  const done = new Set((new URL(req.url).searchParams.get("done") ?? "").split(",").filter(Boolean));
  const picked = pickHeadingDrill(done);
  if (!picked) return NextResponse.json({ error: "no_drills" }, { status: 404 });
  return NextResponse.json(picked);
}

const postSchema = z.object({
  id: z.string().min(3).max(80),
  summary: z.string().min(2).max(300),
  choice: z.string().min(1).max(8),
  locale: z.enum(["en", "vi"]).optional(),
});

const SYSTEM = `You coach an IELTS learner (band 5.5, aiming for 6.5) on Matching Headings.
Their method: read the paragraph, write a 3–8 word summary of its MAIN idea BEFORE looking at the headings, then pick the heading that means the same as the summary.

You get the paragraph, the learner's summary, the heading they picked, and the correct heading.
Return ONLY JSON:
{
  "summary_verdict": "main_idea" | "partly" | "detail" | "off",
  "summary_comment": string,   // 1–2 sentences: did the summary catch the main idea, or did it fix on one example / detail / the first sentence only?
  "key_sentence": string,      // the sentence (copied exactly from the paragraph) that best carries the main idea
  "why_correct": string,       // 1–2 sentences: how the correct heading paraphrases the paragraph (name the words)
  "trap": string,              // if they picked wrong: why that heading looked right (word match? only one part of the paragraph?) — else ""
  "better_summary": string     // a 3–8 word summary of the main idea, in English
}
Write summary_comment, why_correct and trap in the requested language. Be direct and specific; no generic advice.`;

/** POST {id, summary, choice} — grades the pick and comments on the summary. */
export async function POST(req: Request) {
  const user = await requireOpenAiUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { id, summary, choice, locale = "vi" } = parsed.data;
  const drill = headingDrillWithAnswer(id);
  if (!drill) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const picked = choice.trim().toLowerCase();
  const correct = picked === drill.answer;
  const headingText = (l: string) => drill.headings.find((h) => h.letter.toLowerCase() === l)?.text ?? l;
  const base = {
    correct,
    answer: drill.answer,
    answerText: headingText(drill.answer),
  };

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ ...base, coach: null });
  try {
    const openai = createOpenAI({ apiKey });
    const res = await openai.chat.completions.create({
      model: MODEL,
      temperature: 0.3,
      max_tokens: 700,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: `Language: ${locale === "vi" ? "Vietnamese" : "English"}

PARAGRAPH ${drill.letter}:
${drill.paragraph}

LEARNER'S SUMMARY: ${summary}
HEADING THEY PICKED: ${headingText(picked)}
CORRECT HEADING: ${base.answerText}`,
        },
      ],
    });
    const coach = JSON.parse(res.choices[0]?.message?.content ?? "{}") as Record<string, unknown>;
    return NextResponse.json({ ...base, coach });
  } catch (e) {
    console.error("headings-trainer", e);
    return NextResponse.json({ ...base, coach: null });
  }
}
