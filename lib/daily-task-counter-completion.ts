import type { SupabaseClient } from "@supabase/supabase-js";

/** Mark counter-backed daily task complete when threshold met. */
export async function maybeCompleteCounterTask(
  db: SupabaseClient,
  userId: string,
  taskDate: string,
  taskKey: string,
  value: number,
  threshold: number,
): Promise<boolean> {
  if (value < threshold) return false;
  const { error } = await db.from("daily_tasks").upsert(
    {
      user_id: userId,
      task_date: taskDate,
      task_key: taskKey,
      completed_at: new Date().toISOString(),
      auto_detected: true,
    },
    { onConflict: "user_id,task_date,task_key", ignoreDuplicates: false },
  );
  return !error;
}

/** Remove completion when progress drops below threshold (e.g. legacy watch → writing). */
export async function maybeUncompleteCounterTask(
  db: SupabaseClient,
  userId: string,
  taskDate: string,
  taskKey: string,
  value: number,
  threshold: number,
): Promise<void> {
  if (value >= threshold) return;
  await db
    .from("daily_tasks")
    .delete()
    .eq("user_id", userId)
    .eq("task_date", taskDate)
    .eq("task_key", taskKey);
}

/** Complete or uncomplete to match current counter value. */
export async function syncCounterTaskCompletion(
  db: SupabaseClient,
  userId: string,
  taskDate: string,
  taskKey: string,
  value: number,
  threshold: number,
): Promise<boolean> {
  if (value >= threshold) {
    return maybeCompleteCounterTask(db, userId, taskDate, taskKey, value, threshold);
  }
  await maybeUncompleteCounterTask(db, userId, taskDate, taskKey, value, threshold);
  return false;
}
