import {
  IELTS_WRITING_DAILY_TARGET_WORDS,
  IELTS_WRITING_DAILY_TASK_ID,
} from "@/lib/daily-ielts-writing-task";
import {
  YOUTUBE_LEARN_TASK_ID,
  YOUTUBE_WATCH_TARGET_SECONDS,
} from "@/lib/daily-youtube-learn";

/** Sidebar progress (numbers only — units live in the task title if needed). */
export function formatDailyTaskCounter(
  taskId: string,
  value: number,
  target: number,
  _isVi: boolean,
  counters?: Record<string, number>,
): string {
  if (taskId === YOUTUBE_LEARN_TASK_ID) {
    const watchMin = Math.floor(
      (counters?.youtube_watch_sec ?? 0) / 60,
    );
    const watchGoalMin = Math.floor(YOUTUBE_WATCH_TARGET_SECONDS / 60);
    const vocab = Math.min(value, target);
    return `${vocab}/${target} · ${Math.min(watchMin, watchGoalMin)}/${watchGoalMin}m`;
  }
  if (taskId === IELTS_WRITING_DAILY_TASK_ID) {
    const goal =
      target > IELTS_WRITING_DAILY_TARGET_WORDS
        ? IELTS_WRITING_DAILY_TARGET_WORDS
        : target;
    return `${Math.min(value, goal)}/${goal}`;
  }
  return `${value}/${target}`;
}
