import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import type { AiCardQuiz } from "@/lib/flashcard-quiz-ai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const cardSchema = z.object({
  word: z.string().min(1).max(120),
  definition: z.string().max(1200).optional(),
  example: z.string().max(2000).optional(),
  partOfSpeech: z.string().max(40).optional(),
});

const bodySchema = z.object({
  card: cardSchema,
  poolHints: z
    .array(
      z.object({
        word: z.string().max(120),
        definition: z.string().max(400).optional(),
      }),
    )
    .max(10)
    .optional(),
});

const optionSchema = z.object({
  id: z.string().min(1).max(8),
  label: z.string().min(1).max(220),
});

const quizSchema = z.object({
  context: z
    .object({
      prompt: z.string().min(1).max(300),
      sentence: z.string().min(8).max(400),
      highlight: z.string().min(1).max(80),
      options: z.array(optionSchema).min(3).max(4),
      correctId: z.string().min(1).max(8),
    })
    .nullable(),
  sentence: z
    .object({
      prompt: z.string().min(1).max(300),
      lemma: z.string().min(1).max(120),
      options: z.array(optionSchema).min(3).max(4),
      correctId: z.string().min(1).max(8),
    })
    .nullable(),
  gap: z
    .object({
      prompt: z.string().min(1).max(300),
      before: z.string().max(300),
      after: z.string().max(300),
      answer: z.string().min(1).max(80),
      options: z.array(optionSchema).max(4).optional(),
      correctId: z.string().max(8).optional(),
    })
    .nullable(),
});

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateMc(
  block: {
    options: { id: string; label: string }[];
    correctId: string;
  } | null,
): typeof block {
  if (!block) return null;
  const ids = new Set(block.options.map((o) => o.id));
  if (!ids.has(block.correctId) || block.options.length < 3) return null;
  const labels = block.options.map((o) => o.label.toLowerCase());
  if (new Set(labels).size !== labels.length) return null;
  return block;
}

function validateGap(
  block: {
    prompt: string;
    before: string;
    after: string;
    answer: string;
    options?: { id: string; label: string }[];
    correctId?: string;
  } | null,
): typeof block {
  if (!block) return null;
  const answer = block.answer.trim();
  if (!answer) return null;
  if (!block.before.trim() && !block.after.trim()) return null;
  return block;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Quiz generation unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const word = body.card.word.trim();
  const definition = stripHtml(body.card.definition ?? "");
  const example = stripHtml(body.card.example ?? "");
  const pos = (body.card.partOfSpeech ?? "").trim();
  const poolHints = (body.poolHints ?? [])
    .map((h) => ({
      word: h.word.trim(),
      definition: stripHtml(h.definition ?? "").slice(0, 200),
    }))
    .filter((h) => h.word.length > 0);

  const prompt = `You create varied English vocabulary practice for a single learner card.

TARGET CARD:
- Word/phrase: ${word}
${pos ? `- Part of speech: ${pos}` : ""}
${definition ? `- Learner's gloss (paraphrase, do NOT copy verbatim as the only correct option): ${definition.slice(0, 500)}` : ""}
${example ? `- Reference example (may adapt, do not always reuse verbatim): ${example.slice(0, 400)}` : ""}

OTHER WORDS IN THE SET (use only for wrong options / distractors — do not test these as the answer):
${poolHints.length > 0 ? poolHints.map((h) => `• ${h.word}${h.definition ? `: ${h.definition}` : ""}`).join("\n") : "• (none provided)"}

Generate THREE multiple-choice exercises as JSON. Use ids "a","b","c","d". Exactly one correct option per exercise.

1) "context" — NEW natural sentence using the target word/phrase; highlight the target in "highlight". Ask what it means IN THAT SENTENCE. Options: 4 short paraphrases (8–18 words); correct must match the sentence meaning; wrong options plausible but wrong for THIS sentence (not random unrelated words).

2) "sentence" — lemma field = how to show the target (e.g. "missing out (phr.)"). Four FULL sentences: one correct usage of the target; three wrong sentences that misuse it, use a different word, or describe a different idea. Do NOT reuse the definition text as a sentence option.

3) "gap" — TYPED gap fill: one sentence with the target word removed. Split at the blank into "before" and "after". Set "answer" to the exact word/phrase the learner must type (correct inflected form as used in the sentence). Prompt should ask them to type the missing word. Do NOT include multiple-choice options.

Rules:
- Be creative; avoid copying the learner's definition word-for-word in prompts or correct option.
- All content in English.
- If impossible (no definition and no example), set that section to null.
- options labels must be unique.

Respond with ONLY valid JSON:
{
  "context": { "prompt", "sentence", "highlight", "options": [{"id","label"}], "correctId" } | null,
  "sentence": { "prompt", "lemma", "options", "correctId" } | null,
  "gap": { "prompt", "before", "after", "answer" } | null
}`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.65,
      max_tokens: 1400,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
    const parsed = quizSchema.parse(JSON.parse(json));

    const ctxBlock = parsed.context;
    const sentBlock = parsed.sentence;
    const gapBlock = parsed.gap;

    const quiz: AiCardQuiz = {
      context:
        ctxBlock && validateMc(ctxBlock)
          ? {
              type: "context",
              prompt: ctxBlock.prompt,
              sentence: ctxBlock.sentence,
              highlight: ctxBlock.highlight,
              options: ctxBlock.options,
              correctId: ctxBlock.correctId,
            }
          : null,
      sentence:
        sentBlock && validateMc(sentBlock)
          ? {
              type: "sentence",
              prompt: sentBlock.prompt,
              lemma: sentBlock.lemma,
              options: sentBlock.options,
              correctId: sentBlock.correctId,
            }
          : null,
      gap:
        gapBlock && validateGap(gapBlock)
          ? {
              type: "gap",
              prompt: gapBlock.prompt,
              before: gapBlock.before,
              after: gapBlock.after,
              answer: gapBlock.answer.trim(),
              options: gapBlock.options ?? [],
              correctId: gapBlock.correctId ?? "a",
            }
          : null,
    };

    if (!quiz.context && !quiz.sentence && !quiz.gap) {
      return NextResponse.json(
        { error: "Could not generate quiz for this card" },
        { status: 422 },
      );
    }

    return NextResponse.json({ quiz, source: "ai" as const });
  } catch (e) {
    console.error("flashcards generate-quiz", e);
    return NextResponse.json(
      { error: "Quiz generation failed" },
      { status: 500 },
    );
  }
}
