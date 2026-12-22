import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { parseFlashcardBilingualMeaning } from "@/lib/flashcard-bilingual-meaning";

const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const bodySchema = z.object({
  word: z.string().min(1).max(120),
  partOfSpeech: z.string().max(40).optional(),
  meaning: z.string().max(800),
  readingExample: z.string().max(400).optional(),
  needsSynonyms: z.boolean(),
  needsAntonyms: z.boolean(),
  needsDictionaryExample: z.boolean(),
  needsVietnameseMeaning: z.boolean(),
});

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  if (!process.env.OPENAI_API_KEY?.trim()) {
    return NextResponse.json(
      { error: "Enrichment unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  if (
    !body.needsSynonyms &&
    !body.needsAntonyms &&
    !body.needsDictionaryExample &&
    !body.needsVietnameseMeaning
  ) {
    return NextResponse.json({});
  }

  const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const parsedMeaning = parseFlashcardBilingualMeaning(body.meaning);
  const englishMeaning = parsedMeaning.english || body.meaning;

  const tasks: string[] = [];
  if (body.needsSynonyms) tasks.push("synonyms (2–4 common words/phrases)");
  if (body.needsAntonyms) tasks.push("antonyms (2–4 words/phrases)");
  if (body.needsDictionaryExample) {
    tasks.push(
      "one natural example sentence using the target word (different wording from the reading example if one is given)",
    );
  }
  if (body.needsVietnameseMeaning) {
    tasks.push(
      "vietnameseMeaning: a short natural Vietnamese gloss (2–8 words, no English)",
    );
  }

  const prompt = `Fill ONLY the missing vocabulary fields for an English learner flashcard (Vietnamese + English).

Word: ${body.word}
${body.partOfSpeech ? `Part of speech: ${body.partOfSpeech}` : ""}
English meaning: ${englishMeaning.slice(0, 500)}
${body.readingExample?.trim() ? `Learner's reading sentence (context only): ${body.readingExample.slice(0, 300)}` : ""}

Generate: ${tasks.join("; ")}.

Return JSON only:
{
  ${body.needsSynonyms ? '"synonyms": ["word1", "word2"],' : ""}
  ${body.needsAntonyms ? '"antonyms": ["word1", "word2"],' : ""}
  ${body.needsDictionaryExample ? '"examples": ["One full example sentence."],' : ""}
  ${body.needsVietnameseMeaning ? '"vietnameseMeaning": "nghĩa tiếng Việt ngắn"' : ""}
}
Omit keys that were not requested. Example sentence in English only.`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: 0.35,
      max_tokens: 450,
      response_format: { type: "json_object" },
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = JSON.parse(raw) as {
      synonyms?: unknown;
      antonyms?: unknown;
      examples?: unknown;
      vietnameseMeaning?: unknown;
    };

    const asStrings = (v: unknown): string[] =>
      Array.isArray(v)
        ? v
            .filter((x): x is string => typeof x === "string")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

    return NextResponse.json({
      ...(body.needsSynonyms
        ? { synonyms: asStrings(parsed.synonyms).slice(0, 6) }
        : {}),
      ...(body.needsAntonyms
        ? { antonyms: asStrings(parsed.antonyms).slice(0, 6) }
        : {}),
      ...(body.needsDictionaryExample
        ? { examples: asStrings(parsed.examples).slice(0, 1) }
        : {}),
      ...(body.needsVietnameseMeaning &&
      typeof parsed.vietnameseMeaning === "string" &&
      parsed.vietnameseMeaning.trim()
        ? { vietnameseMeaning: parsed.vietnameseMeaning.trim().slice(0, 120) }
        : {}),
    });
  } catch (err) {
    console.error("flashcards/enrich-gaps", err);
    return NextResponse.json(
      { error: "Could not enrich flashcard" },
      { status: 500 },
    );
  }
}
