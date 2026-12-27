import type { SupabaseClient } from "@supabase/supabase-js";
import { IELTS_MISTAKE_LOG_COUNTER_KEY, IELTS_MISTAKE_LOG_DAILY_TASK_ID } from "@/lib/daily-ielts-mistake-log-task";
import { dailyTaskWeekdayTargetOn, dailyTaskWeekdayTargetToday } from "@/lib/daily-task-schedule";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import {
  CHESS_ANALYSIS_DAILY_COUNTER_KEY,
  CHESS_ANALYSIS_DAILY_TASK_ID,
  CHESS_PUZZLES_DAILY_TARGET,
  DEFAULT_DAILY_TASK_TEMPLATES,
} from "@/lib/daily-task-defaults";
import {
  FOOTBALL_READ_COUNTER_KEY,
  FOOTBALL_READ_TASK_ID,
} from "@/lib/daily-football-read";
import {
  VNEXPRESS_READ_COUNTER_KEY,
  VNEXPRESS_READ_TASK_ID,
} from "@/lib/daily-vnexpress-read";
import {
  YOUTUBE_WATCH_COUNTER_KEY,
  YOUTUBE_WATCH_DAILY_TARGET,
  YOUTUBE_WATCH_TASK_ID,
} from "@/lib/daily-youtube-watch";

/** Counter-backed daily tasks — keep in sync with daily-tasks-auto-detect.ts */
export const DAILY_COUNTER_TASKS: Record<string, { counterKey: string }> = {
  [VNEXPRESS_READ_TASK_ID]: { counterKey: VNEXPRESS_READ_COUNTER_KEY },
  [FOOTBALL_READ_TASK_ID]: { counterKey: FOOTBALL_READ_COUNTER_KEY },
  [YOUTUBE_WATCH_TASK_ID]: { counterKey: YOUTUBE_WATCH_COUNTER_KEY },
  vocab_10: { counterKey: "vocab_ai" },
  vocab_practice_daily: { counterKey: "vocab_practice" },
  chess_puzzles_15: { counterKey: "chess" },
  [CHESS_ANALYSIS_DAILY_TASK_ID]: { counterKey: CHESS_ANALYSIS_DAILY_COUNTER_KEY },
  diary_write: { counterKey: "diary_words" },
  [IELTS_MISTAKE_LOG_DAILY_TASK_ID]: { counterKey: IELTS_MISTAKE_LOG_COUNTER_KEY },
};

export function isCounterBackedDailyTask(taskKey: string): boolean {
  return taskKey in DAILY_COUNTER_TASKS;
}

/** Effective daily target for a counter task (DB template → default seed). */
export async function resolveCounterTaskThreshold(
  db: SupabaseClient,
  userId: string,
  taskKey: string,
  fallback?: number | null,
  date?: string,
): Promise<number | null> {
  const weekday = date
    ? dailyTaskWeekdayTargetOn(taskKey, date)
    : dailyTaskWeekdayTargetToday(taskKey);
  if (weekday) return weekday;
  const { data: tmpl } = await db
    .from("daily_task_templates")
    .select("target_count")
    .eq("user_id", userId)
    .eq("id", taskKey)
    .maybeSingle();

  return thresholdFrom(taskKey, tmpl?.target_count, fallback);
}

/** The template's own target, else the fallback, else the default one. */
function thresholdFrom(taskKey: string, fromDb: unknown, fallback?: number | null): number | null {
  if (typeof fromDb === "number" && fromDb > 0) return fromDb;

  if (typeof fallback === "number" && Number.isFinite(fallback) && fallback > 0) {
    return Math.floor(fallback);
  }

  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find((t) => t.id === taskKey);
  if (typeof seed?.target_count === "number" && seed.target_count > 0) {
    return seed.target_count;
  }

  if (taskKey === "chess_puzzles_15") {
    return CHESS_PUZZLES_DAILY_TARGET;
  }
  if (taskKey === YOUTUBE_WATCH_TASK_ID) return YOUTUBE_WATCH_DAILY_TARGET;

  return null;
}

/** Client-side effective target when template row is stale (null target_count). */
export function effectiveCounterTargetCount(
  taskId: string,
  targetCount: number | null,
): number | null {
  const weekday = dailyTaskWeekdayTargetToday(taskId);
  if (weekday) return weekday;
  if (typeof targetCount === "number" && targetCount > 0) return targetCount;
  if (!isCounterBackedDailyTask(taskId)) return targetCount;
  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find((t) => t.id === taskId);
  if (typeof seed?.target_count === "number" && seed.target_count > 0) {
    return seed.target_count;
  }
  if (taskId === "chess_puzzles_15") return CHESS_PUZZLES_DAILY_TARGET;
  if (taskId === YOUTUBE_WATCH_TASK_ID) return YOUTUBE_WATCH_DAILY_TARGET;
  return null;
}

/** Drop stale ticks when counter is below threshold (all counter-backed tasks). */
export async function reconcileDailyCounterCompletions(
  db: SupabaseClient,
  userId: string,
  date: string,
): Promise<void> {
  const [templates, counters, ticks] = await Promise.all([
    db.from("daily_task_templates").select("id,target_count").eq("user_id", userId),
    db.from("daily_task_counters").select("counter_key,value").eq("user_id", userId).eq("counter_date", date),
    db.from("daily_tasks").select("task_key,completed_at").eq("user_id", userId).eq("task_date", date),
  ]);
  // Unknown state: change nothing.
  if (templates.error || counters.error || ticks.error) return;
  const target = new Map(templates.data.map((r) => [r.id as string, r.target_count]));
  const count = new Map(counters.data.map((r) => [r.counter_key as string, Number(r.value) || 0]));
  const tick = new Map(ticks.data.map((r) => [r.task_key as string, Boolean(r.completed_at)]));
  await Promise.all(
    Object.entries(DAILY_COUNTER_TASKS).map(async ([taskKey, { counterKey }]) => {
      const threshold = dailyTaskWeekdayTargetOn(taskKey, date) || thresholdFrom(taskKey, target.get(taskKey));
      if (!threshold) return;
      const value = count.get(counterKey) ?? 0;
      // Already right: done and ticked, or not done and no row.
      if (value >= threshold ? tick.get(taskKey) : !tick.has(taskKey)) return;
      await syncCounterTaskCompletion(db, userId, date, taskKey, value, threshold);
    }),
  );
}

/** User-made task with a daily target (e.g. "GTA5 0/3") — progress is set by hand. */
export function isManualCounterTask(taskId: string, targetCount: number | null | undefined): boolean {
  return taskId.startsWith("manual_") && typeof targetCount === "number" && targetCount > 0;
}

/**
 * Counter key backing a task's progress, or null for plain tick tasks.
 * Built-in counter tasks use their fixed key; custom counted tasks use their own id.
 */
export function counterKeyForTemplate(
  taskId: string,
  targetCount: number | null | undefined,
): string | null {
  if (DAILY_COUNTER_TASKS[taskId]) return DAILY_COUNTER_TASKS[taskId].counterKey;
  return isManualCounterTask(taskId, targetCount) ? taskId : null;
}
