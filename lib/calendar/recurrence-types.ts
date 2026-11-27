export type RecurrenceFreq = "DAILY" | "WEEKLY" | "MONTHLY";

export type RecurrenceEnd =
  | { kind: "never" }
  | { kind: "until"; date: string } // YYYY-MM-DD, inclusive
  | { kind: "count"; count: number }; // total occurrences, counted from dtstart

/** The pattern of a series — independent of its content (title/time/color/note),
 *  which lives alongside it on the stored rule row. */
export type RecurrenceRule = {
  freq: RecurrenceFreq;
  interval: number; // >=1 — "every N days/weeks/months"
  byweekday?: number[]; // 0=Sun..6=Sat — only meaningful for WEEKLY
  end: RecurrenceEnd;
};

/** Everything needed to generate occurrences for a series, as stored. */
export type StoredRecurrenceRule = {
  seriesId: string;
  title: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color: string;
  durationDays: number;
  freq: RecurrenceFreq;
  interval: number;
  byweekday?: number[];
  dtstart: string; // YYYY-MM-DD
  until?: string; // YYYY-MM-DD, inclusive
  count?: number;
};

export type StoredRecurrenceException = {
  seriesId: string;
  occurrenceDate: string; // YYYY-MM-DD, the original virtual date
  kind: "cancelled" | "modified";
  title?: string;
  date?: string;
  endDate?: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color?: string;
};

/** Repeat dropdown presets in the Add Event modal — each maps to a concrete
 *  RecurrenceRule once the start date is known. */
export type RepeatPreset =
  | "none"
  | "daily"
  | "weekdays"
  | "weekly"
  | "monthly"
  | "custom";

export const REPEAT_PRESETS: RepeatPreset[] = [
  "none",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
  "custom",
];

/** Quick-pick weekday combinations shown under "Repeat on" when the Custom
 *  unit is Weeks — 0=Sun..6=Sat. */
export const WEEKDAY_PRESETS: { key: string; days: number[] }[] = [
  { key: "everyDay", days: [0, 1, 2, 3, 4, 5, 6] },
  { key: "weekdays", days: [1, 2, 3, 4, 5] },
  { key: "monWedFri", days: [1, 3, 5] },
  { key: "monTueWedThu", days: [1, 2, 3, 4] },
  { key: "tueThu", days: [2, 4] },
  { key: "weekend", days: [0, 6] },
];

/** Synthetic id for a generated occurrence — never a real DB row id.
 *  Real (anchor-less) occurrences and legacy materialized rows always use a
 *  plain uuid; only rule-generated occurrences use this `occ:` scheme. */
export function buildOccurrenceId(seriesId: string, date: string): string {
  return `occ:${seriesId}:${date}`;
}

export function parseOccurrenceId(
  id: string,
): { seriesId: string; date: string } | null {
  if (!id.startsWith("occ:")) return null;
  const rest = id.slice(4);
  const sep = rest.lastIndexOf(":");
  if (sep < 0) return null;
  const seriesId = rest.slice(0, sep);
  const date = rest.slice(sep + 1);
  if (!seriesId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { seriesId, date };
}

export type RecurrenceEditScope = "this" | "following" | "all";
