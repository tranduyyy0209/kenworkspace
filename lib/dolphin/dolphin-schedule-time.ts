import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { appLocalDateYmd, getAppTimeZone } from "@/lib/app-timezone";

/** Wall clock for Preply chat / profile-open schedule (US Eastern by default). */
export function getDolphinScheduleTimeZone(): string {
  return getAppTimeZone();
}

/** Round up to next :00 or :30 in the schedule timezone. */
export function ceilTo30InScheduleZone(
  d: Date,
  tz: string = getDolphinScheduleTimeZone(),
): Date {
  const z = toZonedTime(d, tz);
  z.setSeconds(0, 0);
  z.setMilliseconds(0);
  const m = z.getMinutes();
  if (m === 0 || m === 30) {
    return fromZonedTime(z, tz);
  }
  if (m < 30) {
    z.setMinutes(30);
  } else {
    z.setMinutes(0);
    z.setHours(z.getHours() + 1);
  }
  return fromZonedTime(z, tz);
}

/** `YYYY-MM-DDTHH:mm` wall clock in schedule TZ (exact minutes). */
export function formatDolphinScheduleLocalExact(
  d: Date,
  tz: string = getDolphinScheduleTimeZone(),
): string {
  return formatInTimeZone(d, tz, "yyyy-MM-dd'T'HH:mm");
}

/** Snap to next :00 / :30 in schedule TZ for datetime-local display. */
export function formatDolphinScheduleLocal30(
  d: Date,
  tz: string = getDolphinScheduleTimeZone(),
): string {
  return formatDolphinScheduleLocalExact(ceilTo30InScheduleZone(d, tz), tz);
}

/** Parse schedule wall clock → UTC instant (not browser local). */
export function parseDolphinScheduleLocal(
  value: string,
  tz: string = getDolphinScheduleTimeZone(),
): Date | null {
  const trimmed = value.trim();
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(trimmed);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const wall = `${m[1]} ${m[2]}:${m[3]}:00`;
  const utc = fromZonedTime(wall, tz);
  if (Number.isNaN(utc.getTime())) return null;
  return utc;
}

export function snapDolphinScheduleLocalTo30Ceil(
  value: string,
  tz: string = getDolphinScheduleTimeZone(),
): string {
  if (!value.trim()) return value;
  const d = parseDolphinScheduleLocal(value, tz);
  if (!d) return value;
  return formatDolphinScheduleLocal30(d, tz);
}

/** Nearest upcoming :00/:30 slots for pretrial chat phases (student timeline). */
export function defaultPretrialNearNowOpenLocals(
  nowMs: number = Date.now(),
): {
  studentCatalogAt: string;
  tutorAt: string;
  studentAt: string;
} {
  const tz = getDolphinScheduleTimeZone();
  const catalog = ceilTo30InScheduleZone(new Date(nowMs + 2 * 60_000), tz);
  const tutor = ceilTo30InScheduleZone(
    new Date(catalog.getTime() + 15 * 60_000),
    tz,
  );
  const student = ceilTo30InScheduleZone(
    new Date(tutor.getTime() + 15 * 60_000),
    tz,
  );
  return {
    studentCatalogAt: formatDolphinScheduleLocalExact(catalog, tz),
    tutorAt: formatDolphinScheduleLocalExact(tutor, tz),
    studentAt: formatDolphinScheduleLocalExact(student, tz),
  };
}

/** `YYYY-MM-DD` for "today" in the schedule timezone. */
export function dolphinScheduleTodayYmd(
  now: Date = new Date(),
  tz: string = getDolphinScheduleTimeZone(),
): string {
  return appLocalDateYmd(now, tz);
}

export function dolphinScheduleTimeZoneLabel(
  tz: string = getDolphinScheduleTimeZone(),
): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      timeZoneName: "short",
    }).formatToParts(new Date());
    return parts.find((p) => p.type === "timeZoneName")?.value ?? tz;
  } catch {
    return tz;
  }
}
