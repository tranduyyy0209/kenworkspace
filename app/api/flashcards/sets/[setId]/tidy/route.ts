import { NextResponse } from "next/server";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  buildTidySetPrompt,
  FLASHCARD_REGISTERS,
  humanizeSetNameSuggestion,
  isMeaningfulSetRename,
  isFragmentationRename,
  looksLikeTaxonomySetName,
  parseJsonFromModel,
  resolveMoveTarget,
  type SetSnapshot,
  type TidySetResult,
} from "@/lib/flashcard-set-ai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

type Ctx = { params: Promise<{ setId: string }> };

const outlierSchema = z.object({
  cardId: z.string(),
  word: z.string(),
  suggestedSetName: z.string().min(1).max(80),
  register: z.string(),
  reason: z.string().min(1).max(300),
});

const responseSchema = z.object({
  suggestedSetName: z.string().nullable(),
  setNameReason: z.string(),
  outliers: z.array(outlierSchema).max(12),
});

/** POST — suggest set rename + cards that look misplaced. */
export async function POST(req: Request, { params }: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Tidy unavailable (missing API key)" },
      { status: 503 },
    );
  }

  const { setId } = await params;

  const { data: setRow } = await supabaseServer
    .from("flashcard_sets")
    .select("id,name")
    .eq("user_id", user.id)
    .eq("id", setId)
    .maybeSingle();

  if (!setRow) {
    return NextResponse.json({ error: "Set not found" }, { status: 404 });
  }

  const { data: cardRows } = await supabaseServer
    .from("flashcard_cards")
    .select("id,word")
    .eq("user_id", user.id)
    .eq("set_id", setId)
    .order("created_at", { ascending: true });

  const cards = (cardRows ?? []).map((r) => ({
    id: r.id as string,
    word: (r.word as string).trim(),
  }));

  if (cards.length < 2) {
    return NextResponse.json(
      { error: "Need at least 2 cards to tidy a set" },
      { status: 400 },
    );
  }

  const { data: allSets } = await supabaseServer
    .from("flashcard_sets")
    .select("id,name")
    .eq("user_id", user.id);

  const otherIds = (allSets ?? [])
    .map((s) => s.id as string)
    .filter((id) => id !== setId);

  const samples = new Map<string, string[]>();
  const counts = new Map<string, number>();
  if (otherIds.length > 0) {
    const { data: otherCards } = await supabaseServer
      .from("flashcard_cards")
      .select("set_id,word")
      .eq("user_id", user.id)
      .in("set_id", otherIds)
      .order("created_at", { ascending: false });
    for (const id of otherIds) {
      samples.set(id, []);
      counts.set(id, 0);
    }
    for (const row of otherCards ?? []) {
      const sid = row.set_id as string;
      counts.set(sid, (counts.get(sid) ?? 0) + 1);
      const arr = samples.get(sid);
      if (arr && arr.length < 6) arr.push((row.word as string).trim());
    }
  }

  const otherSets: SetSnapshot[] = (allSets ?? [])
    .filter((s) => (s.id as string) !== setId)
    .map((s) => ({
      id: s.id as string,
      name: s.name as string,
      sampleWords: samples.get(s.id as string) ?? [],
      cardCount: counts.get(s.id as string) ?? 0,
    }));

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [
        {
          role: "user",
          content: buildTidySetPrompt(setRow.name as string, cards, otherSets),
        },
      ],
      temperature: 0.45,
      max_tokens: 1200,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = responseSchema.parse(parseJsonFromModel(raw));

    const validIds = new Set(cards.map((c) => c.id));
    const outliers = parsed.outliers
      .filter((o) => validIds.has(o.cardId))
      .flatMap((o) => {
        const resolved = resolveMoveTarget(o.suggestedSetName, otherSets);
        if (!resolved) return [];
        return [
          {
            cardId: o.cardId,
            word: o.word,
            suggestedSetName: resolved.setName,
            targetAction: resolved.action,
            register: FLASHCARD_REGISTERS.includes(
              o.register as (typeof FLASHCARD_REGISTERS)[number],
            )
              ? (o.register as TidySetResult["outliers"][0]["register"])
              : "other",
            reason: o.reason.trim(),
          },
        ];
      });

    let suggestedSetName = parsed.suggestedSetName?.trim() || null;
    if (suggestedSetName && looksLikeTaxonomySetName(suggestedSetName)) {
      suggestedSetName = humanizeSetNameSuggestion(suggestedSetName);
    }
    const otherNames = otherSets.map((s) => s.name);
    if (
      suggestedSetName &&
      (isFragmentationRename(setRow.name as string, suggestedSetName) ||
        !isMeaningfulSetRename(
          setRow.name as string,
          suggestedSetName,
          otherNames,
        ))
    ) {
      suggestedSetName = null;
    }

    const result: TidySetResult = {
      suggestedSetName,
      setNameReason: parsed.setNameReason.trim(),
      outliers,
    };

    return NextResponse.json(result);
  } catch (e) {
    console.error("[flashcards/sets/tidy]", e);
    return NextResponse.json({ error: "Tidy failed" }, { status: 500 });
  }
}
