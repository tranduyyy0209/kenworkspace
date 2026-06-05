import type { SupabaseClient } from "@supabase/supabase-js";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import {
  VOCAB_REMINDER_COUNTER_KEY,
  VOCAB_REMINDER_DAILY_TARGET,
  VOCAB_REMINDER_TASK_ID,
} from "@/lib/vocab-reminder-daily";

function localDateYmd(): string {
  return new Date().toISOString().slice(0, 10);
}

/** +1 Word reminder daily counter after a passed gate sentence (server-side). */
export async function incrementVocabReminderOnPass(
  db: SupabaseClient,
  userId: string,
): Promise<{ value: number; completed: boolean }> {
  const today = localDateYmd();
  const { data, error } = await db.rpc("increment_daily_task_counter", {
    p_user_id: userId,
    p_date: today,
    p_key: VOCAB_REMINDER_COUNTER_KEY,
  });
  if (error) throw error;
  const value = typeof data === "number" ? data : 0;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    today,
    VOCAB_REMINDER_TASK_ID,
    value,
    VOCAB_REMINDER_DAILY_TARGET,
  );
  return { value, completed };
}
