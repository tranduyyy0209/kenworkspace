import {
  appLocalDateYmd,
  appLocalHour,
  getMsUntilAppMidnight,
} from "@/lib/app-timezone";

/** Daily Tasks calendar day — Vietnam (independent of app-wide US Eastern). */
export const DAILY_TASK_TIMEZONE = "Asia/Ho_Chi_Minh";

export function getDailyTaskTimeZone(): string {
  return DAILY_TASK_TIMEZONE;
}

/** Client + server: today's daily-task date in Vietnam time. */
export function dailyTaskLocalDate(now?: Date): string {
  return appLocalDateYmd(now ?? new Date(), DAILY_TASK_TIMEZONE);
}

export function dailyTaskLocalHour(now: Date = new Date()): number {
  return appLocalHour(now, DAILY_TASK_TIMEZONE);
}

export function getMsUntilDailyTaskMidnight(now: Date = new Date()): number {
  return getMsUntilAppMidnight(now, DAILY_TASK_TIMEZONE);
}

/** API routes: prefer client `YYYY-MM-DD`, else daily-task calendar day (VN). */
export function resolveDailyTaskCalendarDate(
  clientDate?: string | null,
): string {
  const d = clientDate?.trim();
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return dailyTaskLocalDate();
}

/** @deprecated Prefer {@link resolveDailyTaskCalendarDate}. */
export const resolveAppCalendarDate = resolveDailyTaskCalendarDate;
