import type { SupabaseClient } from "@supabase/supabase-js";
import { appLocalDateYmd, getAppTimeZone } from "@/lib/app-timezone";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import { countWordsFromHtml } from "@/lib/diary-stats";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

/** Daily sidebar task id (legacy name `ielts_watch`, now tracks writing words). */
export const IELTS_WRITING_DAILY_TASK_ID = "ielts_watch";
export const IELTS_WRITING_WORDS_COUNTER_KEY = "ielts_writing_words";
export const IELTS_WRITING_DAILY_TARGET_WORDS = 150;

/** @deprecated Use IELTS_WRITING_DAILY_TASK_ID — kept for imports. */
export const IELTS_WATCH_TASK_ID = IELTS_WRITING_DAILY_TASK_ID;

function todayIso(): string {
  return appLocalDateYmd();
}

function isUpdatedOnDate(iso: string, date: string): boolean {
  try {
    return appLocalDateYmd(new Date(iso), getAppTimeZone()) === date;
  } catch {
    return iso.slice(0, 10) === date;
  }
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
  const completed = await syncCounterTaskCompletion(
    db,
    userId,
    date,
    IELTS_WRITING_DAILY_TASK_ID,
    value,
    threshold,
  );
  return { value, completed, threshold };
}

/** Drop stale ticks when counter is below today's word goal (e.g. legacy watch task). */
export async function reconcileIeltsWritingDailyCompletion(
  db: SupabaseClient,
  userId: string,
  date = todayIso(),
): Promise<void> {
  const threshold = await resolveThreshold(db, userId);
  const { data: row } = await db
    .from("daily_task_counters")
    .select("value")
    .eq("user_id", userId)
    .eq("counter_date", date)
    .eq("counter_key", IELTS_WRITING_WORDS_COUNTER_KEY)
    .maybeSingle();

  const stored =
    typeof row?.value === "number" && Number.isFinite(row.value) ? row.value : null;
  const value =
    stored != null ? stored : await computeDailyTask1WordsTotal(db, userId, date);

  await syncCounterTaskCompletion(
    db,
    userId,
    date,
    IELTS_WRITING_DAILY_TASK_ID,
    value,
    threshold,
  );
}
