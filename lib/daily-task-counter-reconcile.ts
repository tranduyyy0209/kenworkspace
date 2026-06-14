import type { SupabaseClient } from "@supabase/supabase-js";
import { reconcileChessPuzzleDailyCounterFromAttempts } from "@/lib/chess/chess-puzzle-daily-counter";
import { reconcileIeltsWritingDailyCompletion } from "@/lib/daily-ielts-writing-task";
import { reconcileDailyCounterCompletions } from "@/lib/daily-task-counter-tasks";
import { syncYoutubeLearnTaskCompletion } from "@/lib/daily-youtube-learn";

/** Sync counters + completion ticks from source tables (chess attempts, writing drafts, etc.). */
export async function runDailyCounterReconciliation(
  db: SupabaseClient,
  userId: string,
  date: string,
): Promise<void> {
  await Promise.all([
    reconcileIeltsWritingDailyCompletion(db, userId, date).catch(() => {}),
    reconcileDailyCounterCompletions(db, userId, date).catch(() => {}),
    reconcileChessPuzzleDailyCounterFromAttempts(userId, date).catch(() => {}),
    syncYoutubeLearnTaskCompletion(db, userId, date).catch(() => {}),
  ]);
}

export async function readDailyTaskCounters(
  db: SupabaseClient,
  userId: string,
  date: string,
): Promise<Record<string, number>> {
  const { data: rows } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", userId)
    .eq("counter_date", date);

  const counters: Record<string, number> = {};
  for (const r of rows ?? []) {
    counters[r.counter_key as string] = r.value as number;
  }
  return counters;
}
