import { NextResponse } from "next/server";
import { apiError } from "@/lib/ielts-mistakes/db.server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { buildRedoQuestion } from "@/lib/ielts-mistakes/question-context.server";
import { formatExpected } from "@/lib/ielts-mistakes/grade";
import { IELTS_MISTAKE_RULES, isIeltsMistakeCategory } from "@/lib/ielts-mistakes/rules";

export const runtime = "nodejs";
export const maxDuration = 60;

const bodySchema = z.object({
  skill: z.enum(["reading", "listening", "writing", "speaking"]),
  setId: z.string().regex(/^cambridge-\d{1,2}$/).nullable().optional(),
  testId: z.string().regex(/^test-\d$/).nullable().optional(),
  questionNumbers: z.array(z.number().int().min(1).max(40)).max(10).optional(),
  userAnswer: z.string().max(300).optional(),
  note: z.string().max(2000).optional(),
  locale: z.enum(["en", "vi"]).optional(),
});

const replySchema = z.object({
  category: z.string(),
  note: z.string().max(600).optional().default(""),
  fix: z.string().max(400).optional().default(""),
  cardFront: z.string().max(200).optional().default(""),
  cardBack: z.string().max(200).optional().default(""),
  targetWord: z.string().max(60).optional().default(""),
});

const RULES_TEXT = IELTS_MISTAKE_RULES.map(
  (r) => `- ${r.id}: ${r.text.en.title} (${r.text.en.detail})`,
).join("\n");

const LANGUAGE = {
  vi: `Write "note" and "fix" in Vietnamese (keep English quotes from the test as they are). "fix" starts with a verb, e.g. "Gạch chân…", "Chờ nghe hết…", "Soát…".`,
  en: `Write "note" and "fix" in simple English. "fix" starts with a verb, e.g. "Underline…", "Wait until…", "Check…".`,
} as const;

const SYSTEM = (locale: "en" | "vi") => `You help an IELTS learner (band 6.0, aiming for 6.5) log ONE mistake in their mistake book. Return only JSON.

Pick exactly one "category":
${RULES_TEXT}
- paraphrase: the answer was missed because the question and passage/transcript use different words for the same idea.
- vocab: a key word was simply unknown.
- other: none of the above.

${LANGUAGE[locale]}

Fields:
- "category": one id from the list above.
- "note": one short sentence: what went wrong in THIS question (quote the key words).
- "fix": one short, concrete action for next time, starting with a verb. Not generic advice.
- "cardFront"/"cardBack": only for paraphrase or vocab: the question-side phrase and the matching passage/transcript phrase (or an English word and its meaning${locale === "vi" ? " in Vietnamese" : " in simple English"}). Otherwise "".
- "targetWord": only for spelling / plural mistakes (final-check): the correctly spelled answer word. Otherwise "".
Never invent passage text: use only the context given.`;

/** POST — AI fills in rule, note, fix (and a paraphrase pair) for one mistake. Suggestions only. */
export async function POST(req: Request) {
  const user = await requireOpenAiUser(req);
  if (user instanceof NextResponse) return user;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return apiError("openai_not_configured", 503);
  }

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid", 400);
  }
  const { skill, setId, testId, questionNumbers = [], userAnswer = "", note = "", locale = "en" } =
    parsed.data;

  const contexts: string[] = [];
  if ((skill === "reading" || skill === "listening") && setId && testId) {
    for (const q of questionNumbers.slice(0, 2)) {
      const rq = await buildRedoQuestion(skill, setId, testId, q).catch(() => null);
      if (!rq) continue;
      contexts.push(
        [
          `Question ${q} (${skill} part ${rq.part})`,
          rq.instruction && `Instructions: ${rq.instruction}`,
          rq.questionText && `Question: ${rq.questionText}`,
          rq.options && `Options:\n${rq.options}`,
          `Correct answer: ${formatExpected(rq.expected)}`,
          rq.evidence && `Evidence in the ${skill === "reading" ? "passage" : "transcript"}: ${rq.evidence}`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }
  }
  if (contexts.length === 0 && !note.trim()) {
    return apiError("suggest_needs_context", 400);
  }

  const userPrompt = [
    ...contexts,
    `Student's answer: ${userAnswer.trim() || "(blank / not given)"}`,
    note.trim() && `Student's own note: ${note.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const openai = createOpenAI({ apiKey });
    const model = process.env.IELTS_QUESTION_TUTOR_MODEL?.trim() || "gpt-4o";
    const res = await openai.chat.completions.create({
      model,
      temperature: 0.2,
      max_tokens: 500,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM(locale) },
        { role: "user", content: userPrompt },
      ],
    });
    const raw = res.choices[0]?.message?.content ?? "{}";
    const reply = replySchema.safeParse(JSON.parse(raw));
    if (!reply.success) throw new Error("bad AI reply");
    const r = reply.data;
    const category = isIeltsMistakeCategory(r.category) ? r.category : "other";
    const wantsCard = category === "paraphrase" || category === "vocab";
    return NextResponse.json({
      category,
      note: r.note.trim(),
      fix: r.fix.trim(),
      card:
        wantsCard && r.cardFront.trim()
          ? { front: r.cardFront.trim(), back: r.cardBack.trim() }
          : null,
      targetWord: category === "final-check" ? r.targetWord.trim() : "",
    });
  } catch (e) {
    console.error("[ielts-mistakes] suggest", e);
    return apiError("suggest_failed", 502);
  }
}
