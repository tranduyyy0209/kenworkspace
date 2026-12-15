/**
 * Weekday schedule for daily tasks. A task listed here only shows (and only
 * counts toward the day and the streak) on its weekdays; every other task is
 * daily. Weekdays: 0 = Sunday … 6 = Saturday, on the daily-task calendar
 * (Vietnam time).
 *
 * IELTS (2026-12-10): weekdays (Mon–Fri) Reading + Listening, done at work;
 * weekend (Sat/Sun) Writing + Speaking, done at home. Sunday: Plan week.
 */
import { dailyTaskLocalDate } from "@/lib/daily-task-date";

export const DAILY_TASK_WEEKDAYS: Record<string, readonly number[]> = {
  ielts_reading_passage: [1, 2, 3, 4, 5],
  ielts_listening_part: [1, 2, 3, 4, 5],
  ielts_watch: [6, 0], // IELTS Writing
  // Speaking needs steady practice: short Tue/Thu sessions plus the weekend.
  ielts_speaking_practice: [2, 4, 6, 0],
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

/**
 * Targets that differ by weekday (0 = Sunday), overriding the template's target_count on those days.
 * IELTS Writing: Saturday Task 1 (150 words), Sunday Task 2 (250 words).
 */
export const DAILY_TASK_WEEKDAY_TARGETS: Record<string, Partial<Record<number, number>>> = {
  ielts_watch: { 6: 150, 0: 250 },
};

/** The weekday target for `taskId` on `ymd`, or null when that day uses the template's own target. */
export function dailyTaskWeekdayTargetOn(taskId: string, ymd: string): number | null {
  return DAILY_TASK_WEEKDAY_TARGETS[taskId]?.[weekdayOfYmd(ymd)] ?? null;
}

export function dailyTaskWeekdayTargetToday(taskId: string): number | null {
  return dailyTaskWeekdayTargetOn(taskId, dailyTaskLocalDate());
}
