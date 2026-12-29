import { NextResponse } from "next/server";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { resolveAppCalendarDate } from "@/lib/daily-task-date";
import {
  countDueSpelling,
  countSpellingDoneSince,
  dueSpellingItems,
  readSpellingProgress,
  recordSpelling,
  saveSpellingProgress,
  seedSpellingWords,
  spellingResultsSince,
} from "@/lib/ielts-mistakes/spelling.server";
import { PART1_ROUND_SIZE, SPELLING_DAILY_LIMIT, SPELLING_DAY_DONE } from "@/lib/ielts-mistakes/spelling";

export const runtime = "nodejs";
export const maxDuration = 30;

/** GET — adds any new words (Mistake log, Listening near-misses), then today's words. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    await seedSpellingWords(user.id);
    // ?count=1: how many are due, and (with &since=, the start of the user's day)
    // how many were answered today: the Today tile, without loading sentences.
    const params = new URL(req.url).searchParams;
    const since = params.get("since");
    const sinceIso = since && Number.isFinite(Date.parse(since)) ? new Date(since).toISOString() : null;
    if (params.get("count") === "1") {
      const [due, doneToday, saved] = await Promise.all([
        countDueSpelling(user.id),
        sinceIso ? countSpellingDoneSince(user.id, sinceIso) : Promise.resolve(0),
        readSpellingProgress(user.id, resolveAppCalendarDate(params.get("date"))),
      ]);
      return NextResponse.json({ due, doneToday, ...saved });
    }
    // With &since=: also the day's earlier words, so a session left halfway goes on from there.
    const before = sinceIso ? await spellingResultsSince(user.id, sinceIso) : { right: 0, missed: [] };
    const room = Math.max(0, SPELLING_DAILY_LIMIT - before.right - before.missed.length);
    // ?limit=n: only what is left of today's share (never more than the daily limit).
    const asked = Number(params.get("limit"));
    const limit = Number.isFinite(asked) && asked >= 0 ? Math.min(asked, room) : room;
    if (limit === 0) return NextResponse.json({ items: [], due: await countDueSpelling(user.id), before });
    const { items, due } = await dueSpellingItems(user.id, limit);
    return NextResponse.json({ items, due, before });
  } catch (e) {
    return dbErrorResponse("spelling list", e);
  }
}

/** POST {id, correct} — records one answer (spaced review); {progress, right, date} — the day's progress. */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const body = (await req.json().catch(() => null)) as {
    id?: unknown;
    correct?: unknown;
    progress?: unknown;
    right?: unknown;
    date?: unknown;
  } | null;
  if (typeof body?.progress === "number") {
    const { progress, date } = body;
    const right = body.right ?? 0;
    if (!Number.isInteger(progress) || progress < 1 || progress > SPELLING_DAY_DONE) return apiError("invalid", 400);
    if (typeof right !== "number" || !Number.isInteger(right) || right < 0 || right > PART1_ROUND_SIZE) {
      return apiError("invalid", 400);
    }
    try {
      await saveSpellingProgress(user.id, resolveAppCalendarDate(typeof date === "string" ? date : null), progress, right);
      return NextResponse.json({ ok: true });
    } catch (e) {
      return dbErrorResponse("spelling progress", e);
    }
  }
  if (!body || typeof body.id !== "string" || typeof body.correct !== "boolean") return apiError("invalid", 400);
  try {
    await recordSpelling(user.id, body.id, body.correct);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return dbErrorResponse("spelling review", e);
  }
}
