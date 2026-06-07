import type { SupabaseClient } from "@supabase/supabase-js";
import { appLocalDateYmd } from "@/lib/app-timezone";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import {
  VOCAB_PRACTICE_COUNTER_KEY,
  VOCAB_PRACTICE_DAILY_TARGET,
  VOCAB_PRACTICE_TASK_ID,
} from "@/lib/vocab-practice-daily";

function localDateYmd(): string {
  return appLocalDateYmd();
}

/** +1 Word practice daily counter after a passed gate sentence (server-side). */
export async function incrementVocabReminderOnPass(
  db: SupabaseClient,
  userId: string,
): Promise<{ value: number; completed: boolean }> {
  const today = localDateYmd();
  const { data, error } = await db.rpc("increment_daily_task_counter", {
    p_user_id: userId,
    p_date: today,
    p_key: VOCAB_PRACTICE_COUNTER_KEY,
  });
  if (error) throw error;
  const value = typeof data === "number" ? data : 0;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    today,
    VOCAB_PRACTICE_TASK_ID,
    value,
    VOCAB_PRACTICE_DAILY_TARGET,
  );
  return { value, completed };
}
