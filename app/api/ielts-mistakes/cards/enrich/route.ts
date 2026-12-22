import { NextResponse } from "next/server";
import { apiError, cardSelect, db, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { loadCardContexts } from "@/lib/ielts-mistakes/card-context.server";
import { enrichCards, isVocabularyCard } from "@/lib/ielts-mistakes/enrich.server";
import { mapIeltsParaphraseCardRow, type IeltsParaphraseCardRow } from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";
export const maxDuration = 30;

/** Cards per run: one run stays well under Netlify's 30 s limit. */
const MAX_CARDS = 36;

/**
 * POST {ids?} — gives paraphrase cards (English on both sides) without a
 * pattern their pattern, tip and three quiz distractors. With ids, only those
 * cards (the review queue); without, the next batch. Returns the updated cards
 * and whether more are left.
 */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return apiError("openai_not_configured", 503);

  let ids: string[] = [];
  try {
    const body = (await req.json().catch(() => ({}))) as { ids?: unknown };
    if (Array.isArray(body.ids)) ids = body.ids.filter((x): x is string => typeof x === "string").slice(0, MAX_CARDS);
  } catch {
    /* no body */
  }

  try {
    let q = db()
      .from("ielts_paraphrase_cards")
      .select("id,mistake_id,front,back")
      .eq("user_id", user.id)
      .is("pattern", null)
      .is("flashcard_id", null)
      .order("due_at", { ascending: true })
      .limit(MAX_CARDS * 2);
    if (ids.length) q = q.in("id", ids);
    const { data: rows, error } = await q;
    if (error) throw error;
    const pending = ((rows ?? []) as { id: string; mistake_id: string | null; front: string; back: string | null }[])
      .filter((c) => !isVocabularyCard(c.front, c.back ?? ""))
      .slice(0, MAX_CARDS);
    if (pending.length === 0) return NextResponse.json({ cards: [], remaining: false });

    const contexts = await loadCardContexts(user.id, pending).catch(() => ({}) as Record<string, never>);
    const results = await enrichCards(
      apiKey,
      pending.map((c) => ({ id: c.id, front: c.front, back: c.back ?? "", ctx: contexts[c.id] ?? null })),
    );

    await Promise.all(
      [...results].map(async ([id, e]) => {
        const { error: upErr } = await db()
          .from("ielts_paraphrase_cards")
          .update({ pattern: e.pattern, tip: e.tip, distractors: e.distractors })
          .eq("id", id)
          .eq("user_id", user.id);
        if (upErr) throw upErr;
      }),
    );

    const { data: updated, error: readErr } = await db()
      .from("ielts_paraphrase_cards")
      .select(await cardSelect())
      .eq("user_id", user.id)
      .in("id", [...results.keys()]);
    if (readErr) throw readErr;
    return NextResponse.json({
      cards: ((updated ?? []) as unknown as IeltsParaphraseCardRow[]).map(mapIeltsParaphraseCardRow),
      remaining: !ids.length && pending.length === MAX_CARDS,
    });
  } catch (e) {
    return dbErrorResponse("cards enrich", e);
  }
}
