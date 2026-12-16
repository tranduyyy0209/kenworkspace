import { NextResponse } from "next/server";
import {
  apiError,
  cardSelect,
  cardsHaveRefineColumns,
  db,
  dbErrorResponse,
  requireUser,
} from "@/lib/ielts-mistakes/db.server";
import { loadCardContexts } from "@/lib/ielts-mistakes/card-context.server";
import { refineCardPairs } from "@/lib/ielts-mistakes/refine.server";
import { mapIeltsParaphraseCardRow, type IeltsParaphraseCardRow } from "@/lib/ielts-mistakes/types";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Cards per run. */
const MAX_CARDS = 60;

const VIETNAMESE = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;

/**
 * POST — rewrites the user's not-yet-refined cards that have a test question behind them as
 * "question wording → passage wording" (+ a short Vietnamese meaning). Each card is looked at
 * once: cards with no question, plain vocabulary cards and "no paraphrase" answers are only
 * marked as done. The learner's original note stays on the linked mistake.
 */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  if (process.env.NODE_ENV === "production" && !userHasOpenAiAccess(user.username)) {
    return openAiAccessDeniedResponse();
  }
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return apiError("openai_not_configured", 503);
  if (!(await cardsHaveRefineColumns())) return apiError("needs_migration", 409);

  try {
    const { data: rows, error } = await db()
      .from("ielts_paraphrase_cards")
      .select("id,mistake_id,front,back")
      .eq("user_id", user.id)
      .is("refined_at", null)
      .order("due_at", { ascending: true })
      .limit(MAX_CARDS);
    if (error) throw error;
    const pending = (rows ?? []) as { id: string; mistake_id: string | null; front: string; back: string | null }[];
    if (pending.length === 0) return NextResponse.json({ cards: [], remaining: false });

    const contexts = await loadCardContexts(user.id, pending);
    const now = new Date().toISOString();

    // A word with its Vietnamese meaning is already a good card.
    const toAsk = pending.filter((c) => contexts[c.id] && !VIETNAMESE.test(c.back ?? ""));
    const skipIds = pending.filter((c) => !toAsk.includes(c)).map((c) => c.id);

    const { updates, failedIds } = await refineCardPairs(
      apiKey,
      toAsk.map((c) => ({ id: c.id, note: `${c.front} → ${c.back ?? ""}`, ctx: contexts[c.id]! })),
    );

    for (const [id, u] of updates) {
      const { error: upErr } = await db()
        .from("ielts_paraphrase_cards")
        .update({ ...u, refined_at: now })
        .eq("id", id)
        .eq("user_id", user.id);
      if (upErr) throw upErr;
    }
    const untouched = [
      ...skipIds,
      ...toAsk.filter((c) => !updates.has(c.id) && !failedIds.has(c.id)).map((c) => c.id),
    ];
    if (untouched.length) {
      const { error: markErr } = await db()
        .from("ielts_paraphrase_cards")
        .update({ refined_at: now })
        .eq("user_id", user.id)
        .in("id", untouched);
      if (markErr) throw markErr;
    }

    const changedIds = [...updates.keys()];
    let cards: ReturnType<typeof mapIeltsParaphraseCardRow>[] = [];
    if (changedIds.length) {
      const { data, error: readErr } = await db()
        .from("ielts_paraphrase_cards")
        .select(await cardSelect())
        .eq("user_id", user.id)
        .in("id", changedIds);
      if (readErr) throw readErr;
      cards = (data ?? []).map((r) => mapIeltsParaphraseCardRow(r as unknown as IeltsParaphraseCardRow));
    }
    return NextResponse.json({ cards, remaining: pending.length === MAX_CARDS });
  } catch (e) {
    return dbErrorResponse("cards refine", e);
  }
}
