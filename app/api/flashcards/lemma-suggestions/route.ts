import { NextResponse } from "next/server";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  buildLemmaTidyPrompt,
  filterLemmaTidyCandidates,
  normalizeLemmaSuggestions,
  type LemmaTidySuggestion,
} from "@/lib/flashcard-lemma-tidy";
import { parseJsonFromModel } from "@/lib/flashcard-set-ai";
import {
  FLASHCARD_CARD_SELECT,
  mapFlashcardRow,
  type FlashcardApiRow,
} from "@/lib/flashcard-api-map";
import type { Flashcard } from "@/lib/flashcard-storage";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const requestSchema = z.object({
  setId: z.string().optional(),
});

const responseSchema = z.object({
  suggestions: z.array(
    z.object({
      cardId: z.string(),
      lemma: z.string().min(1).max(80),
      reason: z.string().min(1).max(200),
    }),
  ),
});

const CHUNK_SIZE = 50;

async function lemmaSuggestionsForCards(
  cards: Flashcard[],
): Promise<LemmaTidySuggestion[]> {
  const candidates = filterLemmaTidyCandidates(cards);
  if (!candidates.length) return [];

  const all: LemmaTidySuggestion[] = [];

  for (let i = 0; i < candidates.length; i += CHUNK_SIZE) {
    const chunk = candidates.slice(i, i + CHUNK_SIZE);
    const prompt = buildLemmaTidyPrompt(
      chunk.map((c) => ({
        id: c.id,
        word: c.word,
        partOfSpeech: c.partOfSpeech,
      })),
    );

    const response = await openai.responses.create({
      model: MODEL,
      input: [
        {
          role: "system",
          content:
            "You normalize English vocabulary headwords to dictionary lemmas. Return only valid JSON.",
        },
        { role: "user", content: prompt },
      ],
      text: {
        format: {
          type: "json_schema",
          name: "lemma_suggestions",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              suggestions: {
                type: "array",
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    cardId: { type: "string" },
                    lemma: { type: "string" },
                    reason: { type: "string" },
                  },
                  required: ["cardId", "lemma", "reason"],
                },
              },
            },
            required: ["suggestions"],
          },
        },
      },
    });

    const parsed = responseSchema.safeParse(
      parseJsonFromModel(response.output_text ?? "{}"),
    );
    if (!parsed.success) continue;

    const normalized = normalizeLemmaSuggestions(
      parsed.data.suggestions.map((s) => ({
        cardId: s.cardId,
        currentWord: chunk.find((c) => c.id === s.cardId)?.word ?? "",
        lemma: s.lemma,
        reason: s.reason,
      })),
      cards,
    );
    all.push(...normalized);
  }

  return all;
}

/** POST — suggest dictionary base forms for inflected headwords. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();
  }

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Lemma suggestions unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof requestSchema> = {};
  try {
    body = requestSchema.parse(await req.json().catch(() => ({})));
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  let query = supabaseServer
    .from("flashcard_cards")
    .select(FLASHCARD_CARD_SELECT)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (body.setId) {
    query = query.eq("set_id", body.setId);
  }

  const { data: rows, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const cards = (rows ?? []).map((row) =>
    mapFlashcardRow(row as FlashcardApiRow),
  ) as Flashcard[];

  try {
    const suggestions = await lemmaSuggestionsForCards(cards);
    return NextResponse.json({ suggestions });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Lemma suggestions failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
