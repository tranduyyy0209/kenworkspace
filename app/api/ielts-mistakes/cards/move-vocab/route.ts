import { NextResponse } from "next/server";
import { db, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { MISTAKE_VOCAB_SET_NAME, isMistakeWhere } from "@/lib/ielts-mistakes/types";
import { isVocabularyCard, VIETNAMESE } from "@/lib/ielts-mistakes/enrich.server";

export const runtime = "nodejs";

/**
 * POST — copies the user's vocabulary cards (a word with its Vietnamese
 * meaning) from the paraphrase review into a Flashcards set, and marks each
 * card with the flashcard it became, so the paraphrase review leaves it out.
 * Nothing is deleted. Returns how many were moved and the set id.
 */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    const { data: rows, error } = await db()
      .from("ielts_paraphrase_cards")
      .select("id,front,back,context")
      .eq("user_id", user.id)
      .is("flashcard_id", null);
    if (error) throw error;
    const vocab = ((rows ?? []) as { id: string; front: string; back: string | null; context: string | null }[]).filter(
      (c) => isVocabularyCard(c.front, c.back ?? ""),
    );
    if (vocab.length === 0) return NextResponse.json({ moved: 0, setId: null });

    // Find or make the set.
    const { data: sets, error: setErr } = await db()
      .from("flashcard_sets")
      .select("id")
      .eq("user_id", user.id)
      .eq("name", MISTAKE_VOCAB_SET_NAME)
      .limit(1);
    if (setErr) throw setErr;
    let setId = (sets?.[0]?.id as string | undefined) ?? null;
    if (!setId) {
      const { data: made, error: makeErr } = await db()
        .from("flashcard_sets")
        .insert({ user_id: user.id, name: MISTAKE_VOCAB_SET_NAME, topic: "IELTS" })
        .select("id")
        .single();
      if (makeErr) throw makeErr;
      setId = made.id as string;
    }

    let moved = 0;
    for (const c of vocab) {
      // The English side is the word; the Vietnamese side is its meaning.
      const frontIsVi = VIETNAMESE.test(c.front);
      const word = (frontIsVi ? c.back ?? "" : c.front).trim();
      const definition = (frontIsVi ? c.front : c.back ?? "").trim();
      if (!word) continue;
      // "Cam 18 · Test 2 · Reading P1 · Q8" is a source, not an example sentence.
      const context = (c.context ?? "").trim();
      const example = isMistakeWhere(context) ? "" : context;
      const { data: card, error: insErr } = await db()
        .from("flashcard_cards")
        .insert({ user_id: user.id, set_id: setId, word, definition, example })
        .select("id")
        .single();
      if (insErr) throw insErr;
      const { error: linkErr } = await db()
        .from("ielts_paraphrase_cards")
        .update({ flashcard_id: card.id })
        .eq("id", c.id)
        .eq("user_id", user.id);
      if (linkErr) throw linkErr;
      moved++;
    }
    return NextResponse.json({ moved, setId });
  } catch (e) {
    return dbErrorResponse("cards move-vocab", e);
  }
}
