import { NextResponse } from "next/server";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { countDueSpelling, countSpellingDoneSince, dueSpellingItems, recordSpelling, seedSpellingWords } from "@/lib/ielts-mistakes/spelling.server";
import { SPELLING_DAILY_LIMIT } from "@/lib/ielts-mistakes/spelling";

export const runtime = "nodejs";
export const maxDuration = 30;

/** GET — adds any new words (Mistake log, Listening near-misses, common list), then today's words. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    await seedSpellingWords(user.id);
    // ?count=1: how many are due, and (with &since=, the start of the user's day)
    // how many were answered today: the Today tile, without loading sentences.
    const params = new URL(req.url).searchParams;
    if (params.get("count") === "1") {
      const since = params.get("since");
      const sinceOk = since && Number.isFinite(Date.parse(since));
      const [due, doneToday] = await Promise.all([
        countDueSpelling(user.id),
        sinceOk ? countSpellingDoneSince(user.id, new Date(since).toISOString()) : Promise.resolve(0),
      ]);
      return NextResponse.json({ due, doneToday });
    }
    // ?limit=n: only what is left of today's share (never more than the daily limit).
    const asked = Number(params.get("limit"));
    const limit = Number.isFinite(asked) && asked >= 0 ? Math.min(asked, SPELLING_DAILY_LIMIT) : SPELLING_DAILY_LIMIT;
    if (limit === 0) return NextResponse.json({ items: [], due: await countDueSpelling(user.id) });
    const { items, due } = await dueSpellingItems(user.id, limit);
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
