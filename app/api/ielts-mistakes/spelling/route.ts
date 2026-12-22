import { NextResponse } from "next/server";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { countDueSpelling, dueSpellingItems, recordSpelling, seedSpellingWords } from "@/lib/ielts-mistakes/spelling.server";
import { SPELLING_DAILY_LIMIT } from "@/lib/ielts-mistakes/spelling";

export const runtime = "nodejs";
export const maxDuration = 30;

/** GET — adds any new words (Mistake log, Listening near-misses, common list), then today's words. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    await seedSpellingWords(user.id);
    // ?count=1: just how many are due (the Today tile), without loading sentences.
    if (new URL(req.url).searchParams.get("count") === "1") {
      return NextResponse.json({ due: await countDueSpelling(user.id) });
    }
    const { items, due } = await dueSpellingItems(user.id, SPELLING_DAILY_LIMIT);
    return NextResponse.json({ items, due });
  } catch (e) {
    return dbErrorResponse("spelling list", e);
  }
}

/** POST {id, correct} — records one answer (spaced review). */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const body = (await req.json().catch(() => null)) as { id?: unknown; correct?: unknown } | null;
  if (!body || typeof body.id !== "string" || typeof body.correct !== "boolean") return apiError("invalid", 400);
  try {
    await recordSpelling(user.id, body.id, body.correct);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return dbErrorResponse("spelling review", e);
  }
}
