/**
 * Weekday schedule for daily tasks. A task listed here only shows (and only
 * counts toward the day and the streak) on its weekdays; every other task is
 * daily. Weekdays: 0 = Sunday … 6 = Saturday, on the daily-task calendar
 * (Vietnam time).
 *
 * IELTS rotation (2026-12-06): Mon/Wed/Fri Reading + Speaking,
 * Tue/Thu/Sat Writing + Listening, Sunday off. Sunday: Plan week.
 */
import { dailyTaskLocalDate } from "@/lib/daily-task-date";

export const DAILY_TASK_WEEKDAYS: Record<string, readonly number[]> = {
  ielts_reading_passage: [1, 3, 5],
  ielts_speaking_practice: [1, 3, 5],
  ielts_watch: [2, 4, 6], // IELTS Writing
  ielts_listening_part: [2, 4, 6],
  plan_week: [0], // Sunday: plan next week in the calendar
};

/** Weekday (0 = Sunday) of a `YYYY-MM-DD` calendar date. */
export function weekdayOfYmd(ymd: string): number {
  return new Date(`${ymd}T00:00:00Z`).getUTCDay();
}

export function isDailyTaskScheduledOn(taskId: string, ymd: string): boolean {
  const days = DAILY_TASK_WEEKDAYS[taskId];
  return !days || days.includes(weekdayOfYmd(ymd));
}

export function isDailyTaskScheduledToday(taskId: string): boolean {
  return isDailyTaskScheduledOn(taskId, dailyTaskLocalDate());
}
