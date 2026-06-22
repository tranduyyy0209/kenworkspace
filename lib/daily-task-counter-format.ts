import {
  IELTS_WRITING_DAILY_TARGET_WORDS,
  IELTS_WRITING_DAILY_TASK_ID,
} from "@/lib/daily-ielts-writing-task";

/** Sidebar progress (numbers only — units live in the task title if needed). */
export function formatDailyTaskCounter(
  taskId: string,
  value: number,
  target: number,
  _isVi: boolean,
  counters?: Record<string, number>,
): string {
  if (taskId === IELTS_WRITING_DAILY_TASK_ID) {
    const goal =
      target > IELTS_WRITING_DAILY_TARGET_WORDS
        ? IELTS_WRITING_DAILY_TARGET_WORDS
        : target;
    return `${Math.min(value, goal)}/${goal}`;
  }
  return `${value}/${target}`;
}
