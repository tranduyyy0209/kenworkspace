/** App-time urgency before midnight (22:00 amber, 23:00 red) in US Eastern. */

import {
  appLocalHour,
  getAppTimeZone,
  getMsUntilAppMidnight,
} from "@/lib/app-timezone";

export const URGENCY_WARNING_HOUR = 22;
export const URGENCY_CRITICAL_HOUR = 23;
/** Suggest the daily shutdown flow from this hour onward. */
export const SHUTDOWN_SUGGEST_HOUR = 21;

export type MidnightUrgencyLevel = "normal" | "warning" | "critical";

export type MidnightUrgency = {
  level: MidnightUrgencyLevel;
  msUntilMidnight: number;
  hours: number;
  minutes: number;
  countdownEn: string;
  countdownVi: string;
};

export function getMidnightUrgency(now: Date = new Date()): MidnightUrgency {
  const tz = getAppTimeZone();
  const msUntilMidnight = getMsUntilAppMidnight(now, tz);
  const totalMinutes = Math.floor(msUntilMidnight / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const hour = appLocalHour(now, tz);
  let level: MidnightUrgencyLevel = "normal";
  if (hour >= URGENCY_CRITICAL_HOUR) level = "critical";
  else if (hour >= URGENCY_WARNING_HOUR) level = "warning";

  const countdownEn =
    hours > 0 ? `${hours}h ${minutes}m remaining` : `${minutes}m remaining`;
  const countdownVi =
    hours > 0 ? `Còn ${hours}g ${minutes}p` : `Còn ${minutes}p`;

  return {
    level,
    msUntilMidnight,
    hours,
    minutes,
    countdownEn,
    countdownVi,
  };
}

export function shouldSuggestShutdown(now: Date = new Date()): boolean {
  return appLocalHour(now, getAppTimeZone()) >= SHUTDOWN_SUGGEST_HOUR;
}

export function urgencyHeaderClasses(
  level: MidnightUrgencyLevel,
  dayComplete: boolean,
): string {
  if (dayComplete) return "";
  if (level === "critical") {
    return "bg-gradient-to-r from-rose-50/90 via-rose-50/70 to-transparent text-rose-800 ring-1 ring-rose-300/70 dark:from-rose-950/50 dark:via-rose-950/30 dark:text-rose-200 dark:ring-rose-800/50";
  }
  if (level === "warning") {
    return "bg-gradient-to-r from-amber-50/90 via-amber-50/60 to-transparent text-amber-900 ring-1 ring-amber-300/60 dark:from-amber-950/40 dark:via-amber-950/20 dark:text-amber-100 dark:ring-amber-700/40";
  }
  return "";
}
