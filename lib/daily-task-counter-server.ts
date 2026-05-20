import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

async function resolveThreshold(
  db: SupabaseClient,
  userId: string,
  taskKey: string,
): Promise<number | null> {
  const { data: tmpl } = await db
    .from("daily_task_templates")
    .select("target_count")
    .eq("user_id", userId)
    .eq("id", taskKey)
    .maybeSingle();

  const fromDb = tmpl?.target_count;
  if (typeof fromDb === "number" && fromDb > 0) return fromDb;

  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find((t) => t.id === taskKey);
  if (typeof seed?.target_count === "number" && seed.target_count > 0) {
    return seed.target_count;
  }
  return null;
}

async function maybeCompleteTask(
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

/** Server-side +1 for daily task counters (flashcard save, etc.). */
export async function incrementDailyTaskCounterServer(
  db: SupabaseClient,
  userId: string,
  counterKey: string,
  taskKey: string,
  date = todayIso(),
): Promise<{ value: number; completed: boolean; threshold: number } | null> {
  const threshold = await resolveThreshold(db, userId, taskKey);
  if (!threshold) return null;

  const { data, error } = await db.rpc("increment_daily_task_counter", {
    p_user_id: userId,
    p_date: date,
    p_key: counterKey,
  });

  if (error) {
    console.error("incrementDailyTaskCounterServer", error.message);
    return null;
  }

  const value = typeof data === "number" ? data : 0;
  const completed = await maybeCompleteTask(db, userId, date, taskKey, value, threshold);
  return { value, completed, threshold };
}
