import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseServer } from "@/lib/supabase-server";
import {
  FLASHCARD_REVIEW_POS,
  plainToExampleHtml,
  reviewHeadwordLemma,
} from "@/lib/flashcard-review";

const itemSchema = z.object({
  cardId: z.string().min(1).max(100),
  action: z.enum(["fix", "delete"]),
  word: z.string().min(1).max(120).optional(),
  partOfSpeech: z.enum(FLASHCARD_REVIEW_POS).optional(),
  definition: z.string().min(1).max(600).optional(),
  example: z.string().min(1).max(400).optional(),
});
const bodySchema = z.object({ items: z.array(itemSchema).min(1).max(300) });

type SenseSnapshot = {
  lemma?: string;
  headword?: string;
  senses?: { meaning?: string; [k: string]: unknown }[];
  [k: string]: unknown;
};

/** POST — apply the review suggestions the user ticked. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { items } = parsed.data;

  const ids = [...new Set(items.map((i) => i.cardId))];
  const { data: owned, error } = await supabaseServer
    .from("flashcard_cards")
    .select("id,word,definition,sense_snapshot")
    .eq("user_id", user.id)
    .in("id", ids);
  if (error) return NextResponse.json({ error: "Failed to load cards" }, { status: 500 });
  const byId = new Map((owned ?? []).map((r) => [r.id as string, r]));

  let fixed = 0;
  const toDelete: string[] = [];
  for (const item of items) {
    const row = byId.get(item.cardId);
    if (!row) continue;
    if (item.action === "delete") {
      toDelete.push(item.cardId);
      continue;
    }
    const patch: Record<string, unknown> = {};
    if (item.word) patch.word = item.word.trim();
    if (item.partOfSpeech) patch.part_of_speech = item.partOfSpeech;
    if (item.definition) patch.definition = item.definition.trim();
    if (item.example) patch.example = plainToExampleHtml(item.example);
    if (Object.keys(patch).length === 0) continue;

    // Keep the stored sense in step: quizzes read its lemma and meaning.
    const snap = row.sense_snapshot as SenseSnapshot | null;
    if (snap && typeof snap === "object") {
      const word = (patch.word as string | undefined) ?? (row.word as string);
      const lemma = reviewHeadwordLemma(word);
      const next: SenseSnapshot = { ...snap, lemma };
      if ("headword" in snap) next.headword = lemma;
      const definition = (patch.definition as string | undefined) ?? (row.definition as string);
      if (Array.isArray(snap.senses) && snap.senses[0]) {
        next.senses = [{ ...snap.senses[0], meaning: definition }, ...snap.senses.slice(1)];
      }
      patch.sense_snapshot = next;
    }

    const { error: upErr } = await supabaseServer
      .from("flashcard_cards")
      .update(patch)
      .eq("user_id", user.id)
      .eq("id", item.cardId);
    if (!upErr) fixed += 1;
  }

  let deleted = 0;
  if (toDelete.length > 0) {
    const { data: del } = await supabaseServer
      .from("flashcard_cards")
      .delete()
      .eq("user_id", user.id)
      .in("id", toDelete)
      .select("id");
    deleted = del?.length ?? 0;
  }

  return NextResponse.json({ fixed, deleted });
}
