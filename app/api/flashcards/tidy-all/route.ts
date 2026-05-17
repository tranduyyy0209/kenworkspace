import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  buildTidyAllPrompt,
  coerceMoveToExistingSet,
  FLASHCARD_REGISTERS,
  humanizeSetNameSuggestion,
  isFragmentationRename,
  isMeaningfulSetRename,
  looksLikeTaxonomySetName,
  parseJsonFromModel,
  type SetSnapshot,
  type TidyAllResult,
} from "@/lib/flashcard-set-ai";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

const renameSchema = z.object({
  setId: z.string(),
  currentName: z.string(),
  suggestedSetName: z.string().min(1).max(80),
  reason: z.string().min(1).max(300),
});

const moveSchema = z.object({
  cardId: z.string(),
  word: z.string(),
  fromSetName: z.string(),
  suggestedSetName: z.string().min(1).max(80),
  register: z.string(),
  reason: z.string().min(1).max(300),
});

const responseSchema = z.object({
  setRenames: z.array(renameSchema).max(12),
  moves: z.array(moveSchema).max(25),
  summary: z.string(),
});

/** POST — analyze ALL sets: renames + cross-set moves in one pass. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Organize unavailable (missing API key)" },
      { status: 503 },
    );
  }

  const { data: setRows } = await supabaseServer
    .from("flashcard_sets")
    .select("id,name")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });

  if (!setRows?.length) {
    return NextResponse.json(
      { error: "No sets to organize" },
      { status: 400 },
    );
  }

  const setIds = setRows.map((r) => r.id as string);
  const { data: cardRows } = await supabaseServer
    .from("flashcard_cards")
    .select("id,set_id,word")
    .eq("user_id", user.id)
    .in("set_id", setIds)
    .order("created_at", { ascending: true });

  const cardsBySet = new Map<string, { id: string; word: string }[]>();
  for (const id of setIds) cardsBySet.set(id, []);
  for (const row of cardRows ?? []) {
    const sid = row.set_id as string;
    const list = cardsBySet.get(sid);
    if (list) list.push({ id: row.id as string, word: (row.word as string).trim() });
  }

  const sets = setRows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    cards: cardsBySet.get(r.id as string) ?? [],
  }));

  const totalCards = sets.reduce((n, s) => n + s.cards.length, 0);
  if (totalCards < 2) {
    return NextResponse.json(
      { error: "Need at least 2 cards across your sets" },
      { status: 400 },
    );
  }

  const setNameById = new Map(sets.map((s) => [s.id, s.name]));
  const validCardIds = new Set(
    (cardRows ?? []).map((r) => r.id as string),
  );

  const setSnapshots: SetSnapshot[] = sets.map((s) => ({
    id: s.id,
    name: s.name,
    sampleWords: s.cards.slice(0, 6).map((c) => c.word),
    cardCount: s.cards.length,
  }));

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: buildTidyAllPrompt(sets) }],
      temperature: 0.45,
      max_tokens: 2500,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = responseSchema.parse(parseJsonFromModel(raw));

    const setRenames = parsed.setRenames
      .filter((r) => {
        if (!setNameById.has(r.setId)) return false;
        const current = setNameById.get(r.setId) ?? "";
        let suggested = r.suggestedSetName.trim();
        if (looksLikeTaxonomySetName(suggested)) {
          suggested = humanizeSetNameSuggestion(suggested);
        }
        if (suggested.toLowerCase() === current.toLowerCase()) return false;
        if (isFragmentationRename(current, suggested)) return false;
        return isMeaningfulSetRename(current, suggested);
      })
      .map((r) => {
        let suggested = r.suggestedSetName.trim();
        if (looksLikeTaxonomySetName(suggested)) {
          suggested = humanizeSetNameSuggestion(suggested);
        }
        return {
        setId: r.setId,
        currentName: setNameById.get(r.setId) ?? r.currentName,
        suggestedSetName: suggested,
        reason: r.reason.trim(),
      };
      });

    const moves = parsed.moves
      .filter((m) => validCardIds.has(m.cardId))
      .flatMap((m) => {
        const target = coerceMoveToExistingSet(m.suggestedSetName, setSnapshots);
        if (!target) return [];
        const from = m.fromSetName.trim();
        if (from.toLowerCase() === target.toLowerCase()) return [];
        return [
          {
            cardId: m.cardId,
            word: m.word,
            fromSetName: from,
            suggestedSetName: target,
            register: FLASHCARD_REGISTERS.includes(
              m.register as (typeof FLASHCARD_REGISTERS)[number],
            )
              ? (m.register as TidyAllResult["moves"][0]["register"])
              : "other",
            reason: m.reason.trim(),
          },
        ];
      });

    const result: TidyAllResult = {
      setRenames,
      moves,
      summary: parsed.summary.trim(),
    };

    return NextResponse.json(result);
  } catch (e) {
    console.error("[flashcards/tidy-all]", e);
    return NextResponse.json({ error: "Organize failed" }, { status: 500 });
  }
}
