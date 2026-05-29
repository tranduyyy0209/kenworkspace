import { addDays, addMinutes } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { getCalendarEventStorageTimeZone } from "@/lib/calendar/event-start-utc";

/** Minutes after a passed word before the next vocab push may fire. */
export const VOCAB_PASS_DELAY_MINUTES = 15;

/** Wait before one retry push for the same pending word. */
export const VOCAB_RETRY_DELAY_MS = 60 * 60 * 1000;

function readQuietWindow(): { start: number; end: number } | null {
  if (
    String(process.env.VOCAB_PUSH_QUIET_DISABLED ?? "").trim() === "1" ||
    String(process.env.VOCAB_PUSH_QUIET_DISABLED ?? "")
      .trim()
      .toLowerCase() === "true"
  ) {
    return null;
  }
  const parseHour = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || String(raw).trim() === "") return fallback;
    const n = Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 23) return fallback;
    return n;
  };
  const start = parseHour(process.env.VOCAB_PUSH_QUIET_START_HOUR, 23);
  const end = parseHour(process.env.VOCAB_PUSH_QUIET_END_HOUR, 6);
  if (start === end) return null;
  return { start, end };
}

function localHourInQuietWindow(hour: number, quiet: { start: number; end: number }): boolean {
  if (quiet.start > quiet.end) {
    return hour >= quiet.start || hour < quiet.end;
  }
  return hour >= quiet.start && hour < quiet.end;
}

export function isVocabPushQuietNow(now = new Date()): boolean {
  const quiet = readQuietWindow();
  if (!quiet) return false;
  const tz = getCalendarEventStorageTimeZone();
  const hh = Number(formatInTimeZone(now, tz, "H"));
  return localHourInQuietWindow(hh, quiet);
}

/** Next instant (UTC) at or after `from` that is outside quiet hours. */
export function clampOutOfVocabQuietHours(from: Date): Date {
  const quiet = readQuietWindow();
  if (!quiet) return from;

  const tz = getCalendarEventStorageTimeZone();
  let candidate = from;

  for (let i = 0; i < 3; i++) {
    const hh = Number(formatInTimeZone(candidate, tz, "H"));
    if (!localHourInQuietWindow(hh, quiet)) return candidate;

    const ymd = formatInTimeZone(candidate, tz, "yyyy-MM-dd");
    const endHm = `${String(quiet.end).padStart(2, "0")}:00:00`;
    let atEnd = fromZonedTime(`${ymd} ${endHm}`, tz);
    if (atEnd.getTime() <= candidate.getTime()) {
      const nextYmd = formatInTimeZone(
        addDays(toZonedTime(candidate, tz), 1),
        tz,
        "yyyy-MM-dd",
      );
      atEnd = fromZonedTime(`${nextYmd} ${endHm}`, tz);
    }
    candidate = atEnd;
  }

  return candidate;
}

export function scheduleAfterVocabPass(from = new Date()): Date {
  return clampOutOfVocabQuietHours(
    addMinutes(from, VOCAB_PASS_DELAY_MINUTES),
  );
}

export function scheduleImmediateIfAllowed(from = new Date()): Date {
  return clampOutOfVocabQuietHours(from);
}
