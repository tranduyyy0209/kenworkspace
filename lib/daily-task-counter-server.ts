import type { SupabaseClient } from "@supabase/supabase-js";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

function todayIso(): string {
  return dailyTaskLocalDate();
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

/** Built-in tasks always have a target: no need to read it before counting. */
const hasDefaultTarget = (taskKey: string) =>
  Boolean(DEFAULT_DAILY_TASK_TEMPLATES.find((t) => t.id === taskKey)?.target_count);

/** Server-side +1 for daily task counters (flashcard save, etc.). */
export async function incrementDailyTaskCounterServer(
  db: SupabaseClient,
  userId: string,
  counterKey: string,
  taskKey: string,
  date = todayIso(),
): Promise<{ value: number; completed: boolean; threshold: number } | null> {
  const target = resolveThreshold(db, userId, taskKey);
  if (!hasDefaultTarget(taskKey) && !(await target)) return null;

  const [threshold, { data, error }] = await Promise.all([
    target,
    db.rpc("increment_daily_task_counter", {
      p_user_id: userId,
      p_date: date,
      p_key: counterKey,
    }),
  ]);
  if (!threshold) return null;

  if (error) {
    console.error("incrementDailyTaskCounterServer", error.message);
    return null;
  }

  const value = typeof data === "number" ? data : 0;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    date,
    taskKey,
    value,
    threshold,
  );
  return { value, completed, threshold };
}

/** Server-side add N to a counter (flashcard bulk save, etc.). */
export async function addDailyTaskCounterServer(
  db: SupabaseClient,
  userId: string,
  counterKey: string,
  taskKey: string,
  delta: number,
  date = todayIso(),
): Promise<{ value: number; completed: boolean; threshold: number } | null> {
  const threshold = await resolveThreshold(db, userId, taskKey);
  if (!threshold || delta <= 0) return null;

  const { data, error } = await db.rpc("add_daily_task_counter", {
    p_user_id: userId,
    p_date: date,
    p_key: counterKey,
    p_delta: Math.floor(delta),
  });

  if (error) {
    console.error("addDailyTaskCounterServer", error.message);
    return null;
  }

  const value = typeof data === "number" ? data : 0;
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    date,
    taskKey,
    value,
    threshold,
  );
  return { value, completed, threshold };
}
