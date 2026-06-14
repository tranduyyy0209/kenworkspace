"use client";

import React from "react";
import {
  appLocalDateYmd,
  appZonedDate,
  getAppTimeZone,
} from "@/lib/app-timezone";
import { eventStartUtc } from "@/lib/calendar/event-start-utc";
import type { Locale } from "@/lib/i18n";
import { formatInTimeZone } from "date-fns-tz";

export type EventColor =
  | "blue"
  | "green"
  | "orange"
  | "red"
  | "purple"
  | "pink"
  | "teal"
  | "lime";
export type CalendarEvent = {
  id: string;
  date: string;
  endDate?: string;
  title: string;
  startTime?: string;
  endTime?: string;
  note?: string;
  color: EventColor;
  recurrenceGroupId?: string;
};
export type CalendarEventInput = Omit<CalendarEvent, "id">;
export const COLOR_CLASSES: Record<
  EventColor,
  {
    dot: string;
    border: string;
    bar: string;
    barMuted: string;
  }
> = {
  blue: {
    dot: "bg-blue-600",
    border: "border-blue-500",
    bar: "bg-blue-600 border-l-[4px] border-blue-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-blue-600/88 border-l-[4px] border-blue-950/35 shadow-sm ring-1 ring-black/5",
  },
  green: {
    dot: "bg-green-600",
    border: "border-green-500",
    bar: "bg-green-600 border-l-[4px] border-green-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-green-600/88 border-l-[4px] border-green-950/35 shadow-sm ring-1 ring-black/5",
  },
  orange: {
    dot: "bg-orange-600",
    border: "border-orange-500",
    bar: "bg-orange-600 border-l-[4px] border-orange-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-orange-600/88 border-l-[4px] border-orange-950/35 shadow-sm ring-1 ring-black/5",
  },
  red: {
    dot: "bg-red-600",
    border: "border-red-500",
    bar: "bg-red-600 border-l-[4px] border-red-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-red-600/88 border-l-[4px] border-red-950/35 shadow-sm ring-1 ring-black/5",
  },
  purple: {
    dot: "bg-purple-600",
    border: "border-purple-500",
    bar: "bg-purple-600 border-l-[4px] border-purple-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-purple-600/88 border-l-[4px] border-purple-950/35 shadow-sm ring-1 ring-black/5",
  },
  pink: {
    dot: "bg-pink-600",
    border: "border-pink-500",
    bar: "bg-pink-600 border-l-[4px] border-pink-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-pink-600/88 border-l-[4px] border-pink-950/35 shadow-sm ring-1 ring-black/5",
  },
  teal: {
    dot: "bg-teal-600",
    border: "border-teal-500",
    bar: "bg-teal-600 border-l-[4px] border-teal-950/45 shadow-md ring-1 ring-black/10 dark:ring-white/10",
    barMuted:
      "bg-teal-600/88 border-l-[4px] border-teal-950/35 shadow-sm ring-1 ring-black/5",
  },
  lime: {
    dot: "bg-lime-600",
    border: "border-lime-500",
    bar: "bg-lime-600 border-l-[4px] border-lime-900/50 text-zinc-950 shadow-md ring-1 ring-black/15",
    barMuted:
      "bg-lime-600/90 text-zinc-950 border-l-[4px] shadow-sm ring-1 ring-black/10",
  },
};
export function snapTimeToSlot(timeStr: string | undefined): string {
    if (!timeStr || !/^\d{1,2}:\d{2}$/.test(timeStr))
        return "00:00";
    return timeStr.slice(0, 5);
}
export const COLOR_OPTIONS: EventColor[] = [
  "blue",
  "green",
  "orange",
  "red",
  "purple",
  "pink",
  "teal",
  "lime",
];
export function appLocaleToBcp47(locale: Locale): string {
  return locale === "vi" ? "vi-VN" : "en-US";
}
export function weekdayShortLabels(bcp47: string): string[] {
  const sun = new Date(Date.UTC(2024, 0, 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(sun);
    d.setUTCDate(7 + i);
    return d.toLocaleDateString(bcp47, { weekday: "short" });
  });
}
export function monthShortLabels(bcp47: string): string[] {
  return Array.from({ length: 12 }, (_, m) =>
    new Date(Date.UTC(2024, m, 15)).toLocaleDateString(bcp47, {
      month: "short",
    }),
  );
}
export function formatMonthLongYear(
  bcp47: string,
  year: number,
  monthIndex: number,
): string {
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString(bcp47, {
    month: "long",
    year: "numeric",
  });
}
export function toDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
export function todayKey() {
  return appLocalDateYmd();
}
export type DayCell = {
  dateKey: string;
  day: number;
  month: number;
  year: number;
};
export function generateCalendarWeeks(
  fromYear: number,
  fromMonth: number,
  numMonths: number,
): DayCell[][] {
  const firstOfRange = new Date(fromYear, fromMonth, 1);
  const lastOfRange = new Date(fromYear, fromMonth + numMonths, 0);
  const start = new Date(firstOfRange);
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(lastOfRange);
  end.setDate(end.getDate() + (6 - end.getDay()));
  const weeks: DayCell[][] = [];
  const cur = new Date(start);
  while (cur <= end) {
    const week: DayCell[] = [];
    for (let i = 0; i < 7; i++) {
      week.push({
        dateKey: toDateKey(cur.getFullYear(), cur.getMonth(), cur.getDate()),
        day: cur.getDate(),
        month: cur.getMonth(),
        year: cur.getFullYear(),
      });
      cur.setDate(cur.getDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}
export function formatTime(timeStr: string) {
  const parts = timeStr.split(":");
  const h = Number(parts[0]) || 0;
  const m = Number(parts[1]) || 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? "UTC";
  } catch {
    return "UTC";
  }
}
/** Wall time in storage TZ → same instant, shown in the user’s browser TZ (matches push timing). */
export function formatEventClockLocal(
  dateYmd: string,
  timeHm: string | undefined,
  tz: string,
): string {
  if (!timeHm) return "";
  const utc = eventStartUtc(dateYmd, timeHm);
  if (!utc || Number.isNaN(utc.getTime())) return formatTime(timeHm);
  return formatInTimeZone(utc, tz, "HH:mm");
}
export function roundedNowTime(): string {
  const now = appZonedDate(new Date(), getAppTimeZone());
  const h = now.getHours();
  const m = now.getMinutes();
  if (m === 0) return `${String(h).padStart(2, "0")}:00`;
  if (m <= 30) return `${String(h).padStart(2, "0")}:30`;
  return `${String((h + 1) % 24).padStart(2, "0")}:00`;
}
export function defaultStartFor(dateKey: string) {
  return `${dateKey}T${roundedNowTime()}`;
}
export function defaultEndFor(startDatetime: string) {
  const [date, time] = startDatetime.split("T");
  const parts = (time ?? "00:00").split(":");
  const h = Number(parts[0]) || 0;
  const min = Number(parts[1]) || 0;
  return `${date}T${String((h + 1) % 24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}
export function TimeOnlyRow({
  value,
  onChange,
  minTime,
  timeLabel,
}: {
  value: string;
  onChange: (time: string) => void;
  minTime?: string;
  timeLabel: string;
}) {
  const time = snapTimeToSlot(value);
  const [localTime, setLocalTime] = React.useState(time);
  const committedRef = React.useRef(time);
  React.useEffect(() => {
    if (time !== committedRef.current) {
      setLocalTime(time);
      committedRef.current = time;
    }
  }, [time]);
  const baseCls =
    "w-full max-w-[8rem] rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100";
  const lbl =
    "text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
  const commit = (v: string) => {
    if (!v) return;
    committedRef.current = v;
    onChange(v);
  };
  return (
    <div className="space-y-1">
      <div className={lbl}>{timeLabel}</div>
      <input
        type="time"
        value={localTime}
        min={minTime}
        onChange={(e) => setLocalTime(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
        }}
        className={`${baseCls} tabular-nums`}
        aria-label={timeLabel}
      />
    </div>
  );
}

export function DateTimeRow({
  value,
  onChange,
  min,
  dateLabel,
  timeLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  min?: string;
  dateLabel: string;
  timeLabel: string;
}) {
  const [date, timeRaw] = value.split("T");
  const time = snapTimeToSlot(timeRaw);
  const [localTime, setLocalTime] = React.useState(time);
  const committedTimeRef = React.useRef(time);

  // Sync local state when external value changes (e.g. parent resets end time)
  React.useEffect(() => {
    if (time !== committedTimeRef.current) {
      setLocalTime(time);
      committedTimeRef.current = time;
    }
  }, [time]);

  const commitTime = (v: string) => {
    if (!v) return;
    committedTimeRef.current = v;
    onChange(`${date}T${v}`);
  };

  const baseCls =
    "rounded-lg border border-zinc-300 bg-white px-2 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-zinc-400";
  const lbl =
    "text-[10px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 space-y-1">
        <div className={lbl}>{dateLabel}</div>
        <input
          type="date"
          value={date}
          min={min?.split("T")[0]}
          onChange={(e) => onChange(`${e.target.value}T${time}`)}
          className={`${baseCls} w-full min-w-0`}
        />
      </div>
      <div className="w-[5.75rem] shrink-0 space-y-1">
        <div className={lbl}>{timeLabel}</div>
        <input
          type="time"
          value={localTime}
          onChange={(e) => setLocalTime(e.target.value)}
          onBlur={(e) => commitTime(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") commitTime((e.target as HTMLInputElement).value); }}
          className={`${baseCls} w-full tabular-nums [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-inner-spin-button]:hidden`}
          aria-label={timeLabel}
        />
      </div>
    </div>
  );
}
