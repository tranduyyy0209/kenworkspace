import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveCounterTaskThreshold } from "@/lib/daily-task-counter-tasks";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import {
  VOCAB_AI_COUNTER_KEY,
  VOCAB_AI_DAILY_TARGET,
  VOCAB_AI_TASK_ID,
} from "@/lib/vocab-ai-daily";

/** Today's "Check words" progress vs the user's goal (template target, else default 5). */
export async function fetchVocabDailyProgress(
  db: SupabaseClient,
  userId: string,
): Promise<{ count: number; target: number; met: boolean }> {
  const [{ data }, threshold] = await Promise.all([
    db
      .from("daily_task_counters")
      .select("value")
      .eq("user_id", userId)
      .eq("counter_date", dailyTaskLocalDate())
      .eq("counter_key", VOCAB_AI_COUNTER_KEY)
      .maybeSingle(),
    resolveCounterTaskThreshold(db, userId, VOCAB_AI_TASK_ID, VOCAB_AI_DAILY_TARGET),
  ]);
  const count = typeof data?.value === "number" ? data.value : 0;
  const target = threshold ?? VOCAB_AI_DAILY_TARGET;
  return { count, target, met: count >= target };
}
