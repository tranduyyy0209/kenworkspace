/** Shared timing + copy for calendar and study-schedule web push reminders. */

/**
 * Match `(event_start - offset)` ± this many ms against server `now` when cron runs.
 *
 * Production schedules (`vercel.json` + Netlify `calendar-reminders-cron`) invoke every **15 minutes**.
 * With a 5-minute window, cron ticks can miss the target entirely (gap up to ~7.5 min between ticks).
 * Keep this **≥ half the cron period** so at least one invocation lands inside the window; dedupe rows
 * (`calendar_reminder_sent`, `study_schedule_reminder_sent`) prevent duplicate pushes if two ticks overlap.
 */
export const REMINDER_WINDOW_MS = 600_000;
export const REMINDER_DATE_WINDOW_DAYS = 8;

const MS_MIN = 60_000;
const MS_HOUR = 60 * MS_MIN;
const MS_DAY = 24 * MS_HOUR;

export type ReminderFireSpec = {
  offsetMs: number;
  kind: string;
  title: string;
  /** `whenLocal` = date/time string in push display TZ (from CALENDAR_EVENT_STORAGE_TIMEZONE). */
  calendarBody: (eventTitle: string, whenLocal: string) => string;
  scheduleBody: (
    booker: string,
    column: string,
    whenLocal: string,
  ) => string;
};

/** Fire once when cron hits within REMINDER_WINDOW_MS of (start - offset). */
export const REMINDER_FIRE_SPECS: readonly ReminderFireSpec[] = [
  {
    offsetMs: MS_DAY,
    kind: "before_24h",
    title: "Calendar · 1 day left",
    calendarBody: (t, when) => `${t} — ${when} · 1 day until start`,
    scheduleBody: (booker, column, when) =>
      `${booker} (${column}) — ${when} · 1 day until start`,
  },
  {
    offsetMs: MS_HOUR,
    kind: "before_1h",
    title: "Calendar · 1 hour left",
    calendarBody: (t, when) => `${t} — ${when} · 1 hour until start`,
    scheduleBody: (booker, column, when) =>
      `${booker} (${column}) — ${when} · 1 hour until start`,
  },
  {
    offsetMs: 10 * MS_MIN,
    kind: "before_10",
    title: "Starting soon",
    calendarBody: (t, when) => `${t} — ${when} · 10 minutes until start`,
    scheduleBody: (booker, column, when) =>
      `${booker} (${column}) — ${when} · 10 minutes until start`,
  },
];
