import type { SupabaseClient } from "@supabase/supabase-js";
import {
  maybeCompleteCounterTask,
  maybeUncompleteCounterTask,
} from "@/lib/daily-task-counter-completion";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

export const YOUTUBE_LEARN_TASK_ID = "youtube_learn_daily";
export const YOUTUBE_WATCH_COUNTER_KEY = "youtube_watch_sec";
export const YOUTUBE_VOCAB_COUNTER_KEY = "youtube_vocab";

/** 15 minutes of play time (pause does not count). */
export const YOUTUBE_WATCH_TARGET_SECONDS = 15 * 60;
export const YOUTUBE_VOCAB_TARGET = 5;
export const YOUTUBE_WATCH_TICK_SECONDS = 30;

export async function getCounterValue(
  db: SupabaseClient,
  userId: string,
  date: string,
  counterKey: string,
): Promise<number> {
  const { data } = await db
    .from("daily_task_counters")
    .select("value")
    .eq("user_id", userId)
    .eq("counter_date", date)
    .eq("counter_key", counterKey)
    .maybeSingle();
  return typeof data?.value === "number" ? data.value : 0;
}

export async function resolveYoutubeVocabThreshold(
  db: SupabaseClient,
  userId: string,
): Promise<number> {
  const { data: tmpl } = await db
    .from("daily_task_templates")
    .select("target_count")
    .eq("user_id", userId)
    .eq("id", YOUTUBE_LEARN_TASK_ID)
    .maybeSingle();

  const fromDb = tmpl?.target_count;
  if (typeof fromDb === "number" && fromDb > 0) return fromDb;

  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find((t) => t.id === YOUTUBE_LEARN_TASK_ID);
  return seed?.target_count ?? YOUTUBE_VOCAB_TARGET;
}

/** Task completes only when both watch time and vocab targets are met. */
export async function syncYoutubeLearnTaskCompletion(
  db: SupabaseClient,
  userId: string,
  taskDate: string,
): Promise<boolean> {
  const [watchSec, vocabCount, vocabThreshold] = await Promise.all([
    getCounterValue(db, userId, taskDate, YOUTUBE_WATCH_COUNTER_KEY),
    getCounterValue(db, userId, taskDate, YOUTUBE_VOCAB_COUNTER_KEY),
    resolveYoutubeVocabThreshold(db, userId),
  ]);

  const met =
    watchSec >= YOUTUBE_WATCH_TARGET_SECONDS && vocabCount >= vocabThreshold;

  if (met) {
    return maybeCompleteCounterTask(
      db,
      userId,
      taskDate,
      YOUTUBE_LEARN_TASK_ID,
      vocabCount,
      vocabThreshold,
    );
  }

  await maybeUncompleteCounterTask(
    db,
    userId,
    taskDate,
    YOUTUBE_LEARN_TASK_ID,
    0,
    vocabThreshold,
  );
  return false;
}
