"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import {
  joinDatetimeLocal30Parts,
  parseDatetimeLocal30Parts,
  snapDatetimeLocalTo30,
} from "@/lib/dolphin/pretrial-send-schedule";

const HOURS = Array.from({ length: 24 }, (_, i) =>
  String(i).padStart(2, "0"),
);

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

const fieldClass =
  "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100";

const segmentClass =
  "border-0 bg-transparent px-2 py-1.5 text-sm text-zinc-900 outline-none dark:text-zinc-100";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function datePartToLocalDate(datePart: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!m?.[1] || !m[2] || !m[3]) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const dt = new Date(y, mo, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() !== mo ||
    dt.getDate() !== d
  ) {
    return null;
  }
  return dt;
}

function toDatePart(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function buildMonthCells(viewYear: number, viewMonth: number): (Date | null)[] {
  const first = new Date(viewYear, viewMonth, 1);
  const startPad = first.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (Date | null)[] = Array.from({ length: startPad }, () => null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(viewYear, viewMonth, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function LessonDatePicker({
  id,
  datePart,
  onChange,
  disabled,
  compact,
}: {
  id: string;
  datePart: string;
  onChange: (datePart: string) => void;
  disabled?: boolean;
  compact?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => {
    const d = datePartToLocalDate(datePart);
    return d?.getFullYear() ?? new Date().getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    const d = datePartToLocalDate(datePart);
    return d?.getMonth() ?? new Date().getMonth();
  });

  useEffect(() => {
    if (!open) return;
    const d = datePartToLocalDate(datePart);
    if (!d) return;
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }, [open, datePart]);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const todayPart = toDatePart(new Date());
  const cells = useMemo(
    () => buildMonthCells(viewYear, viewMonth),
    [viewYear, viewMonth],
  );
  const monthLabel = format(new Date(viewYear, viewMonth, 1), "MMMM yyyy");

  function shiftMonth(delta: number) {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  }

  function pickDay(d: Date) {
    onChange(toDatePart(d));
    setOpen(false);
  }

  const triggerLabel = datePartToLocalDate(datePart)
    ? format(datePartToLocalDate(datePart)!, "MMM d, yyyy")
    : "Pick date";

  return (
    <div
      ref={rootRef}
      className={compact ? "relative min-w-0 flex-1" : "relative min-w-0 flex-1"}
    >
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => !disabled && setOpen((v) => !v)}
        className={
          compact
            ? `${segmentClass} flex min-w-0 flex-1 items-center gap-1.5 text-left tabular-nums disabled:cursor-not-allowed disabled:opacity-50`
            : `${fieldClass} flex w-full min-w-0 items-center gap-2 text-left tabular-nums disabled:cursor-not-allowed disabled:opacity-50`
        }
      >
        <CalendarDays className="h-3.5 w-3.5 shrink-0 text-zinc-500 dark:text-zinc-400" />
        <span className="truncate">{triggerLabel}</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Choose lesson date"
          className="absolute left-0 top-[calc(100%+0.35rem)] z-[100] w-[17rem] rounded-xl border border-zinc-200 bg-white p-3 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {monthLabel}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-0.5">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="py-0.5 text-center text-[10px] font-semibold uppercase tracking-wide text-zinc-400 dark:text-zinc-500"
              >
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (!d) {
                return <div key={`empty-${i}`} className="h-7" aria-hidden />;
              }
              const part = toDatePart(d);
              const isSelected = part === datePart;
              const isToday = part === todayPart;
              return (
                <button
                  key={part}
                  type="button"
                  onClick={() => pickDay(d)}
                  className={[
                    "h-7 rounded-md text-xs tabular-nums transition",
                    isSelected
                      ? "bg-zinc-900 font-semibold text-white dark:bg-zinc-100 dark:text-zinc-900"
                      : "text-zinc-800 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800",
                    isToday && !isSelected
                      ? "ring-1 ring-inset ring-blue-500/70"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex justify-end border-t border-zinc-100 pt-2 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => pickDay(new Date())}
              className="rounded-md px-2 py-0.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Today
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DatetimeLocal30Input({
  id,
  value,
  onChange,
  disabled,
  className,
  variant = "default",
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  variant?: "default" | "compact";
}) {
  const parts =
    parseDatetimeLocal30Parts(value) ??
    parseDatetimeLocal30Parts(snapDatetimeLocalTo30(value));

  const datePart = parts?.datePart ?? value.slice(0, 10);
  const hour = parts?.hour ?? "09";
  const minute = parts?.minute ?? "00";
  const compact = variant === "compact";

  function emit(next: { datePart?: string; hour?: string; minute?: "00" | "30" }) {
    onChange(
      joinDatetimeLocal30Parts({
        datePart: next.datePart ?? datePart,
        hour: next.hour ?? hour,
        minute: next.minute ?? minute,
      }),
    );
  }

  if (compact) {
    return (
      <div
        className={`flex w-full min-w-0 items-stretch overflow-visible rounded-lg border border-zinc-300 bg-white shadow-sm dark:border-zinc-600 dark:bg-zinc-900 ${className ?? ""}`}
      >
        <LessonDatePicker
          id={id}
          datePart={datePart}
          onChange={(nextDate) => emit({ datePart: nextDate })}
          disabled={disabled}
          compact
        />
        <div className="flex shrink-0 items-center border-l border-zinc-300 dark:border-zinc-600">
          <select
            aria-label="Hour"
            value={hour}
            onChange={(e) => emit({ hour: e.target.value })}
            disabled={disabled}
            className={`${segmentClass} w-[3.25rem] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50`}
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h}
              </option>
            ))}
          </select>
          <span className="text-xs text-zinc-400">:</span>
          <select
            aria-label="Minute"
            value={minute}
            onChange={(e) =>
              emit({ minute: e.target.value === "30" ? "30" : "00" })
            }
            disabled={disabled}
            className={`${segmentClass} w-[3.25rem] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50`}
          >
            <option value="00">00</option>
            <option value="30">30</option>
          </select>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center sm:gap-2 ${className ?? ""}`}
    >
      <LessonDatePicker
        id={id}
        datePart={datePart}
        onChange={(nextDate) => emit({ datePart: nextDate })}
        disabled={disabled}
      />
      <div className="flex shrink-0 items-center gap-1.5">
        <select
          aria-label="Hour"
          value={hour}
          onChange={(e) => emit({ hour: e.target.value })}
          disabled={disabled}
          className={`${fieldClass} w-[3.75rem] px-2`}
        >
          {HOURS.map((h) => (
            <option key={h} value={h}>
              {h}
            </option>
          ))}
        </select>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">:</span>
        <select
          aria-label="Minute"
          value={minute}
          onChange={(e) =>
            emit({ minute: e.target.value === "30" ? "30" : "00" })
          }
          disabled={disabled}
          className={`${fieldClass} w-[3.75rem] px-2`}
        >
          <option value="00">00</option>
          <option value="30">30</option>
        </select>
      </div>
    </div>
  );
}
