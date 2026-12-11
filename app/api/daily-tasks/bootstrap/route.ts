import { NextResponse } from "next/server";
import { readDailyTaskCounters } from "@/lib/daily-task-counter-reconcile";
import { resolveAppCalendarDate } from "@/lib/daily-task-date";
import { listDailyTaskTemplatesFast } from "@/lib/daily-task-templates-server";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { getStreakStatus } from "@/lib/streak-status";
import { supabaseForUserData } from "@/lib/supabase-server";

function getLocalDate(req: Request): string {
  const url = new URL(req.url);
  return resolveAppCalendarDate(url.searchParams.get("date"));
}

/** GET /api/daily-tasks/bootstrap — templates + tasks + counters in one round trip. */
export async function GET(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const today = getLocalDate(req);
  const db = supabaseForUserData();

  // Everything in parallel: templates no longer gate the other reads.
  const [templates, tasksRes, streak, counters] = await Promise.all([
    listDailyTaskTemplatesFast(db, user.id),
    db
      .from("daily_tasks")
      .select("task_key, completed_at")
      .eq("user_id", user.id)
      .eq("task_date", today),
    getStreakStatus(user.id, today),
    readDailyTaskCounters(db, user.id, today),
  ]);

  const keys = templates.map((t) => t.id);
  const completedMap = new Map(
    (tasksRes.data ?? []).map((r) => [r.task_key, r.completed_at]),
  );
  const tasks = keys.map((key) => ({
    taskKey: key,
    completedAt: completedMap.get(key) ?? null,
  }));

  return NextResponse.json({
    templates,
    tasks,
    streak,
    counters,
    date: today,
  });
}
