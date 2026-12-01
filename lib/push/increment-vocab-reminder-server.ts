import type { SupabaseClient } from "@supabase/supabase-js";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import {
  VOCAB_AI_COUNTER_KEY,
  VOCAB_AI_DAILY_TARGET,
  VOCAB_AI_TASK_ID,
} from "@/lib/vocab-ai-daily";

function localDateYmd(): string {
  return dailyTaskLocalDate();
}

/** +1 Check words daily counter after a passed gate sentence (server-side). */
export async function incrementVocabReminderOnPass(
  db: SupabaseClient,
  userId: string,
): Promise<{ value: number; completed: boolean }> {
  const today = localDateYmd();
  const { data, error } = await db.rpc("increment_daily_task_counter", {
    p_user_id: userId,
    p_date: today,
    p_key: VOCAB_AI_COUNTER_KEY,
  });
  if (error) throw error;
  const value = typeof data === "number" ? data : 0;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    today,
    VOCAB_AI_TASK_ID,
    value,
    VOCAB_AI_DAILY_TARGET,
  );
  return { value, completed };
}
