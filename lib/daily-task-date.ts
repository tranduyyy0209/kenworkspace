import { appLocalDateYmd, resolveAppCalendarDate } from "@/lib/app-timezone";

/** Client + server: today's daily-task date in app timezone (US Eastern). */
export function dailyTaskLocalDate(now?: Date): string {
  return appLocalDateYmd(now);
}

export { resolveAppCalendarDate };
