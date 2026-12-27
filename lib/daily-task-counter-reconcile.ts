import type { SupabaseClient } from "@supabase/supabase-js";
import { reconcileChessPuzzleDailyCounterFromAttempts } from "@/lib/chess/chess-puzzle-daily-counter";
import { reconcileDailyCounterCompletions } from "@/lib/daily-task-counter-tasks";

/** Sync counters + completion ticks from source tables (chess attempts, writing drafts, etc.). */
export async function runDailyCounterReconciliation(
  db: SupabaseClient,
  userId: string,
  date: string,
): Promise<void> {
  // Chess first: the ticks are read from the counters it may raise.
  await reconcileChessPuzzleDailyCounterFromAttempts(userId, date).catch(() => {});
  await reconcileDailyCounterCompletions(db, userId, date).catch(() => {});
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
