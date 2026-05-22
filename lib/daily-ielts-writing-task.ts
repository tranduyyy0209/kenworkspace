import type { SupabaseClient } from "@supabase/supabase-js";
import { countWordsFromHtml } from "@/lib/diary-stats";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

/** Daily sidebar task id (legacy name `ielts_watch`, now tracks writing words). */
export const IELTS_WRITING_DAILY_TASK_ID = "ielts_watch";
export const IELTS_WRITING_WORDS_COUNTER_KEY = "ielts_writing_words";
export const IELTS_WRITING_DAILY_TARGET_WORDS = 150;

/** @deprecated Use IELTS_WRITING_DAILY_TASK_ID — kept for imports. */
export const IELTS_WATCH_TASK_ID = IELTS_WRITING_DAILY_TASK_ID;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function isUpdatedOnDate(iso: string, date: string): boolean {
  return iso.slice(0, 10) === date;
}

/** Sum Task 1 words across all writing drafts touched on `date`. */
export async function computeDailyTask1WordsTotal(
  db: SupabaseClient,
  userId: string,
  date = todayIso(),
): Promise<number> {
  const { data, error } = await db
    .from("writing_progress")
    .select("task1_html, updated_at")
    .eq("user_id", userId);
  if (error) {
    console.error("computeDailyTask1WordsTotal", error.message);
    return 0;
  }
  let total = 0;
  for (const row of data ?? []) {
    const updated = String(row.updated_at ?? "");
    if (!isUpdatedOnDate(updated, date)) continue;
    total += countWordsFromHtml(String(row.task1_html ?? ""));
  }
  return total;
}

async function resolveThreshold(
  db: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data: tmpl } = await db
    .from("daily_task_templates")
    .select("target_count")
    .eq("user_id", userId)
    .eq("id", IELTS_WRITING_DAILY_TASK_ID)
    .maybeSingle();

  const fromDb = tmpl?.target_count;
  if (typeof fromDb === "number" && fromDb > 0) {
    return fromDb > IELTS_WRITING_DAILY_TARGET_WORDS
      ? IELTS_WRITING_DAILY_TARGET_WORDS
      : fromDb;
  }

  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find(
    (t) => t.id === IELTS_WRITING_DAILY_TASK_ID,
  );
  return seed?.target_count ?? IELTS_WRITING_DAILY_TARGET_WORDS;
}

async function maybeCompleteTask(
  db: SupabaseClient,
  userId: string,
  taskDate: string,
  value: number,
  threshold: number,
): Promise<boolean> {
  if (value < threshold) return false;
  const { error } = await db.from("daily_tasks").upsert(
    {
      user_id: userId,
      task_date: taskDate,
      task_key: IELTS_WRITING_DAILY_TASK_ID,
      completed_at: new Date().toISOString(),
      auto_detected: true,
    },
    { onConflict: "user_id,task_date,task_key", ignoreDuplicates: false },
  );
  return !error;
}

/** Sync sidebar counter from all Task 1 drafts saved today. */
export async function syncIeltsWritingWordsDailyCounter(
  db: SupabaseClient,
  userId: string,
  date = todayIso(),
): Promise<{ value: number; completed: boolean; threshold: number } | null> {
  const threshold = await resolveThreshold(db, userId);
  const total = await computeDailyTask1WordsTotal(db, userId, date);

  const { data, error } = await db.rpc("set_daily_task_counter_max", {
    p_user_id: userId,
    p_date: date,
    p_key: IELTS_WRITING_WORDS_COUNTER_KEY,
    p_value: Math.max(0, total),
  });

  if (error) {
    console.error("syncIeltsWritingWordsDailyCounter", error.message);
    return null;
  }

  const value = typeof data === "number" ? data : total;
  const completed = await maybeCompleteTask(db, userId, date, value, threshold);
  return { value, completed, threshold };
}
