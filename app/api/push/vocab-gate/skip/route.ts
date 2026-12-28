import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { completeVocabPushGatePass, fetchVocabPushGates } from "@/lib/push/vocab-push-gate-db";
import { recordVocabReview } from "@/lib/push/vocab-word-reviews";
import { supabaseForUserData } from "@/lib/supabase-server";

const bodySchema = z.object({ wordKey: z.string().min(1).max(400) });

/** POST {wordKey} — moves on to the next word; the skipped one does not count for today. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  try {
    const db = supabaseForUserData();
    const gate = (await fetchVocabPushGates(db, [user.id])).get(user.id);
    // A word opened from its flashcard is not the one in line: nothing to move.
    if (gate?.word_key === body.data.wordKey) {
      await recordVocabReview(db, user.id, gate.word_key, "skip", true);
      await completeVocabPushGatePass(db, user.id);
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("vocab-gate skip", e);
    return NextResponse.json({ error: "Failed to skip" }, { status: 500 });
  }
}
