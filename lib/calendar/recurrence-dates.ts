/**
 * Civil-date (YYYY-MM-DD) arithmetic for the recurrence engine — all via
 * `Date.UTC`, never local-machine time, so results never depend on server or
 * browser timezone (same house style as `addCalendarDaysYmd` in
 * lib/push/send-calendar-reminder.ts). Calendar events already store wall-clock
 * date/time strings (see lib/calendar/wall-storage-convert.ts); this module
 * only ever manipulates the date *string*, never an instant.
 */

export function parseYmd(ymd: string): { y: number; m: number; d: number } {
  const [y, m, d] = ymd.split("-").map(Number);
  return { y: y ?? 1970, m: m ?? 1, d: d ?? 1 };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatYmd(y: number, month1: number, d: number): string {
  return `${y}-${pad2(month1)}-${pad2(d)}`;
}

/** Gregorian YYYY-MM-DD + signed day delta. */
export function addDaysYmd(ymd: string, delta: number): string {
  const { y, m, d } = parseYmd(ymd);
  const x = new Date(Date.UTC(y, m - 1, d + delta));
  return formatYmd(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
}

/** Number of days in `month0` (0=Jan) of `year`, leap-year aware. */
export function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

/** Same day-of-month N months later, clamped to the last day of a short month
 *  (e.g. Jan 31 + 1 month = Feb 28/29, matching Google Calendar's monthly repeat). */
export function addMonthsYmdClamped(ymd: string, deltaMonths: number): string {
  const { y, m, d } = parseYmd(ymd);
  const totalMonths0 = (m - 1) + deltaMonths;
  const yy = y + Math.floor(totalMonths0 / 12);
  const mm0 = ((totalMonths0 % 12) + 12) % 12;
  const day = Math.min(d, daysInMonth(yy, mm0));
  return formatYmd(yy, mm0 + 1, day);
}

/** 0=Sun..6=Sat, computed from the civil date only (no timezone involved). */
export function weekdayOfYmd(ymd: string): number {
  const { y, m, d } = parseYmd(ymd);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Sunday of the week containing `ymd`. */
export function startOfWeekYmd(ymd: string): string {
  return addDaysYmd(ymd, -weekdayOfYmd(ymd));
}

/** Whole-day difference `b - a` (positive when b is later). */
export function daysBetweenYmd(a: string, b: string): number {
  const pa = parseYmd(a);
  const pb = parseYmd(b);
  const ua = Date.UTC(pa.y, pa.m - 1, pa.d);
  const ub = Date.UTC(pb.y, pb.m - 1, pb.d);
  return Math.round((ub - ua) / 86400000);
}

export function compareYmd(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function maxYmd(a: string, b: string): string {
  return compareYmd(a, b) >= 0 ? a : b;
}

export function minYmd(a: string, b: string): string {
  return compareYmd(a, b) <= 0 ? a : b;
}

export function isValidYmd(s: string | null | undefined): s is string {
  if (!s) return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parseYmd(s);
  const x = new Date(Date.UTC(y, m - 1, d));
  return (
    x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d
  );
}
