/** Periodic daytime check-ins + evening shutdown (localStorage, per browser). */

import {
  dailyTaskLocalDate,
  dailyTaskLocalHour,
} from "@/lib/daily-task-date";
import { shouldSuggestShutdown } from "@/lib/daily-midnight-urgency";

/** Auto-nudge interval while the day is incomplete (wall clock). */
export const SHUTDOWN_NUDGE_INTERVAL_MS = 2.5 * 60 * 60 * 1000;

/** Snooze after "Remind me later" during daytime check-ins. */
export const SHUTDOWN_SNOOZE_MS = 2 * 60 * 60 * 1000;

/** First nudge no earlier than this hour (local). */
export const SHUTDOWN_NUDGE_START_HOUR = 8;

const SNOOZE_KEY = "kfc_shutdown_snooze_until";
const LAST_NUDGE_PREFIX = "kfc_shutdown_last_nudge_";
const EVENING_AUTO_PREFIX = "kfc_shutdown_evening_auto_";
const REMINDERS_OFF_PREFIX = "kfc_shutdown_reminders_off_";

function localDateKey(now: Date = new Date()): string {
  return dailyTaskLocalDate(now);
}

function lastNudgeKey(dateKey: string): string {
  return `${LAST_NUDGE_PREFIX}${dateKey}`;
}

export function getShutdownSnoozeUntil(): number {
  if (typeof window === "undefined") return 0;
  const raw = localStorage.getItem(SNOOZE_KEY);
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function setShutdownSnooze(untilMs: number): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(SNOOZE_KEY, String(untilMs));
}

export function clearShutdownSnooze(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SNOOZE_KEY);
}

/** Per-user opt-out of auto shutdown / check-in popups (this browser). */
export function isShutdownRemindersDisabled(userId: string): boolean {
  if (typeof window === "undefined" || !userId) return false;
  return localStorage.getItem(`${REMINDERS_OFF_PREFIX}${userId}`) === "1";
}

export function setShutdownRemindersDisabled(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  localStorage.setItem(`${REMINDERS_OFF_PREFIX}${userId}`, "1");
  clearShutdownSnooze();
}

export function getLastShutdownNudge(dateKey: string): number {
  if (typeof window === "undefined") return 0;
  const raw = localStorage.getItem(lastNudgeKey(dateKey));
  if (!raw) return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function markShutdownNudged(dateKey: string, atMs: number = Date.now()): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(lastNudgeKey(dateKey), String(atMs));
}

export function hasEveningShutdownAutoShown(dateKey: string): boolean {
  if (typeof window === "undefined") return false;
  return sessionStorage.getItem(`${EVENING_AUTO_PREFIX}${dateKey}`) === "1";
}

export function markEveningShutdownAutoShown(dateKey: string): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(`${EVENING_AUTO_PREFIX}${dateKey}`, "1");
}

function isNudgeActiveHour(now: Date): boolean {
  const h = dailyTaskLocalHour(now);
  return h >= SHUTDOWN_NUDGE_START_HOUR && !shouldSuggestShutdown(now);
}

export type ShutdownNudgeMode = "evening" | "daytime";

export function getShutdownNudgeMode(now: Date = new Date()): ShutdownNudgeMode {
  return shouldSuggestShutdown(now) ? "evening" : "daytime";
}

export function shouldAutoShowShutdown(opts: {
  dismissedTonight: boolean;
  completedToday: boolean;
  dayComplete: boolean;
  remindersDisabled?: boolean;
  now?: Date;
}): boolean {
  const now = opts.now ?? new Date();
  if (
    opts.remindersDisabled ||
    opts.dayComplete ||
    opts.dismissedTonight ||
    opts.completedToday
  ) {
    return false;
  }

  const snoozeUntil = getShutdownSnoozeUntil();
  if (snoozeUntil > now.getTime()) return false;

  if (shouldSuggestShutdown(now)) {
    return !hasEveningShutdownAutoShown(localDateKey(now));
  }

  if (!isNudgeActiveHour(now)) return false;

  const dateKey = localDateKey(now);
  const last = getLastShutdownNudge(dateKey);
  if (last === 0) return true;
  return now.getTime() - last >= SHUTDOWN_NUDGE_INTERVAL_MS;
}
