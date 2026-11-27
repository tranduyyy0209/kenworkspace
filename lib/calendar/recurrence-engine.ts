import {
  addDaysYmd,
  addMonthsYmdClamped,
  compareYmd,
  startOfWeekYmd,
  weekdayOfYmd,
} from "@/lib/calendar/recurrence-dates";
import type {
  RecurrenceFreq,
  StoredRecurrenceException,
  StoredRecurrenceRule,
} from "@/lib/calendar/recurrence-types";
import { buildOccurrenceId } from "@/lib/calendar/recurrence-types";
import type { CalendarEvent } from "@/app/calendar/calendar-shared";

/** Absolute safety valve against a malformed rule looping forever — no real
 *  series should ever need this many iterations. */
const MAX_ITERATIONS = 20000;

type Stop = {
  /** Inclusive — generation never produces a date after this, regardless of
   *  until/count (keeps a "never ends" series bounded to the viewed range). */
  hardCapDate: string;
  untilDate?: string;
  count?: number;
};

function enumerateDaily(
  dtstart: string,
  interval: number,
  stop: Stop,
): string[] {
  const out: string[] = [];
  let cursor = dtstart;
  let n = 0;
  let produced = 0;
  while (n < MAX_ITERATIONS) {
    n++;
    if (stop.untilDate && compareYmd(cursor, stop.untilDate) > 0) break;
    if (compareYmd(cursor, stop.hardCapDate) > 0) break;
    produced++;
    out.push(cursor);
    if (stop.count && produced >= stop.count) break;
    cursor = addDaysYmd(cursor, interval);
  }
  return out;
}

function enumerateWeekly(
  dtstart: string,
  interval: number,
  byweekdayRaw: number[] | undefined,
  stop: Stop,
): string[] {
  const byweekday = [
    ...new Set(
      byweekdayRaw && byweekdayRaw.length
        ? byweekdayRaw
        : [weekdayOfYmd(dtstart)],
    ),
  ].sort((a, b) => a - b);
  const weekStart0 = startOfWeekYmd(dtstart);
  const out: string[] = [];
  let produced = 0;
  let block = 0;
  let n = 0;
  outer: while (n < MAX_ITERATIONS) {
    const blockStart = addDaysYmd(weekStart0, block * 7 * interval);
    if (compareYmd(blockStart, stop.hardCapDate) > 0) break;
    for (const wd of byweekday) {
      n++;
      const candidate = addDaysYmd(blockStart, wd);
      if (compareYmd(candidate, dtstart) < 0) continue; // before series start
      if (stop.untilDate && compareYmd(candidate, stop.untilDate) > 0) break outer;
      if (compareYmd(candidate, stop.hardCapDate) > 0) break outer;
      produced++;
      out.push(candidate);
      if (stop.count && produced >= stop.count) break outer;
    }
    block++;
  }
  return out;
}

function enumerateMonthly(
  dtstart: string,
  interval: number,
  stop: Stop,
): string[] {
  const out: string[] = [];
  let produced = 0;
  let i = 0;
  while (i < MAX_ITERATIONS) {
    const candidate = addMonthsYmdClamped(dtstart, i * interval);
    if (stop.untilDate && compareYmd(candidate, stop.untilDate) > 0) break;
    if (compareYmd(candidate, stop.hardCapDate) > 0) break;
    produced++;
    out.push(candidate);
    if (stop.count && produced >= stop.count) break;
    i++;
  }
  return out;
}

/** All occurrence dates for a rule's pattern, from `dtstart` up to whichever
 *  of `untilDate`/`count`/`hardCapDate` is hit first. Count is always
 *  computed from the true start of the series (never from a visible-range
 *  shortcut), so paginating by month can never miscount a COUNT-bounded rule. */
export function enumerateOccurrenceDates(
  dtstart: string,
  freq: RecurrenceFreq,
  interval: number,
  byweekday: number[] | undefined,
  stop: Stop,
): string[] {
  const safeInterval = Math.max(1, Math.floor(interval) || 1);
  switch (freq) {
    case "DAILY":
      return enumerateDaily(dtstart, safeInterval, stop);
    case "WEEKLY":
      return enumerateWeekly(dtstart, safeInterval, byweekday, stop);
    case "MONTHLY":
      return enumerateMonthly(dtstart, safeInterval, stop);
  }
}

/** Expand one stored rule into concrete `CalendarEvent`-shaped occurrences
 *  within [rangeStart, rangeEnd], applying cancelled/modified exceptions.
 *  Every date is real civil-date math (see recurrence-dates.ts) — nothing
 *  here constructs a JS Date tied to an instant/timezone. */
export function expandRuleOccurrences(
  rule: StoredRecurrenceRule,
  exceptions: StoredRecurrenceException[],
  rangeStart: string,
  rangeEnd: string,
): CalendarEvent[] {
  if (compareYmd(rule.dtstart, rangeEnd) > 0) return [];

  const cancelled = new Set<string>();
  const modified = new Map<string, StoredRecurrenceException>();
  for (const ex of exceptions) {
    if (ex.seriesId !== rule.seriesId) continue;
    if (ex.kind === "cancelled") cancelled.add(ex.occurrenceDate);
    else modified.set(ex.occurrenceDate, ex);
  }

  const dates = enumerateOccurrenceDates(
    rule.dtstart,
    rule.freq,
    rule.interval,
    rule.byweekday,
    { hardCapDate: rangeEnd, untilDate: rule.until, count: rule.count },
  );

  const out: CalendarEvent[] = [];
  for (const date of dates) {
    if (compareYmd(date, rangeStart) < 0) continue;
    if (cancelled.has(date)) continue;

    const ex = modified.get(date);
    if (ex) {
      out.push({
        id: buildOccurrenceId(rule.seriesId, date),
        date: ex.date ?? date,
        endDate: ex.endDate,
        title: ex.title ?? rule.title,
        startTime: ex.startTime ?? rule.startTime,
        endTime: ex.endTime ?? rule.endTime,
        note: ex.note ?? rule.note,
        color: (ex.color ?? rule.color) as CalendarEvent["color"],
        recurrenceGroupId: rule.seriesId,
        isRecurring: true,
      });
      continue;
    }

    out.push({
      id: buildOccurrenceId(rule.seriesId, date),
      date,
      endDate: rule.durationDays > 0 ? addDaysYmd(date, rule.durationDays) : undefined,
      title: rule.title,
      startTime: rule.startTime,
      endTime: rule.endTime,
      note: rule.note,
      color: rule.color as CalendarEvent["color"],
      recurrenceGroupId: rule.seriesId,
      isRecurring: true,
    });
  }
  return out;
}
