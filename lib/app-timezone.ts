import { fromZonedTime, toZonedTime } from "date-fns-tz";

/** App-wide timezone for calendar, push quiet hours, etc. (US Eastern). Daily Tasks use {@link DAILY_TASK_TIMEZONE} in lib/daily-task-date.ts. */
export const DEFAULT_APP_TIMEZONE = "America/New_York";

/** Legacy VN zones — migrated to {@link DEFAULT_APP_TIMEZONE}. */
export const LEGACY_VN_APP_TIMEZONES = new Set([
  "Asia/Ho_Chi_Minh",
  "Asia/Bangkok",
  "Asia/Saigon",
]);

function readTimeZoneFromEnv(): string | null {
  if (typeof window !== "undefined") {
    const pub =
      process.env.NEXT_PUBLIC_APP_TIMEZONE?.trim() ||
      process.env.NEXT_PUBLIC_CALENDAR_EVENT_STORAGE_TIMEZONE?.trim();
    if (pub) return pub;
  }
  return (
    process.env.APP_TIMEZONE?.trim() ||
    process.env.CALENDAR_EVENT_STORAGE_TIMEZONE?.trim() ||
    process.env.NEXT_PUBLIC_APP_TIMEZONE?.trim() ||
    process.env.NEXT_PUBLIC_CALENDAR_EVENT_STORAGE_TIMEZONE?.trim() ||
    null
  );
}

/** IANA zone for calendar wall clock, daily-task dates, push quiet hours. */
export function getAppTimeZone(): string {
  const raw = readTimeZoneFromEnv();
  if (!raw || LEGACY_VN_APP_TIMEZONES.has(raw)) {
    return DEFAULT_APP_TIMEZONE;
  }
  return raw;
}

export function normalizeAppTimeZone(tz: string | null | undefined): string {
  const trimmed = tz?.trim();
  if (!trimmed || LEGACY_VN_APP_TIMEZONES.has(trimmed)) {
    return DEFAULT_APP_TIMEZONE;
  }
  return trimmed;
}

/** `YYYY-MM-DD` in the app timezone (not browser local). */
export function appLocalDateYmd(
  now: Date = new Date(),
  tz: string = getAppTimeZone(),
): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function appZonedDate(now: Date = new Date(), tz: string = getAppTimeZone()): Date {
  return toZonedTime(now, tz);
}

export function appLocalHour(now: Date = new Date(), tz: string = getAppTimeZone()): number {
  return appZonedDate(now, tz).getHours();
}

/** Milliseconds until midnight in the app timezone. */
export function getMsUntilAppMidnight(
  now: Date = new Date(),
  tz: string = getAppTimeZone(),
): number {
  const zoned = appZonedDate(now, tz);
  const nextLocal = new Date(zoned);
  nextLocal.setDate(nextLocal.getDate() + 1);
  nextLocal.setHours(0, 0, 0, 0);
  const nextUtc = fromZonedTime(nextLocal, tz);
  return Math.max(0, nextUtc.getTime() - now.getTime());
}

/** Gregorian YYYY-MM-DD + signed day delta (UTC-safe). */
export function addCalendarDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** API routes: prefer client `YYYY-MM-DD`, else app calendar day. */
export function resolveAppCalendarDate(
  clientDate?: string | null,
): string {
  const d = clientDate?.trim();
  if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
  return appLocalDateYmd();
}
