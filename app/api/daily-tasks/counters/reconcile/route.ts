import { NextResponse } from "next/server";
import { resolveAppCalendarDate } from "@/lib/daily-task-date";
import {
  readDailyTaskCounters,
  runDailyCounterReconciliation,
} from "@/lib/daily-task-counter-reconcile";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { supabaseForUserData } from "@/lib/supabase-server";

function getLocalDate(req: Request): string {
  const url = new URL(req.url);
  return resolveAppCalendarDate(url.searchParams.get("date"));
}

/** POST /api/daily-tasks/counters/reconcile — full counter sync (chess, writing, youtube, etc.). */
export async function POST(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const today = getLocalDate(req);
  const db = supabaseForUserData();

  await runDailyCounterReconciliation(db, user.id, today);
  const counters = await readDailyTaskCounters(db, user.id, today);

  return NextResponse.json({ counters, date: today });
}
