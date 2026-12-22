/** Daily-task urgency before midnight (22:00 amber, 23:00 red) in Vietnam time. */

import {
  dailyTaskLocalHour,
  getMsUntilDailyTaskMidnight,
} from "@/lib/daily-task-date";

const URGENCY_WARNING_HOUR = 22;
const URGENCY_CRITICAL_HOUR = 23;
/** Suggest the daily shutdown flow from this hour onward. */
const SHUTDOWN_SUGGEST_HOUR = 21;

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
  const msUntilMidnight = getMsUntilDailyTaskMidnight(now);
  const totalMinutes = Math.floor(msUntilMidnight / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const hour = dailyTaskLocalHour(now);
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
  return dailyTaskLocalHour(now) >= SHUTDOWN_SUGGEST_HOUR;
}
