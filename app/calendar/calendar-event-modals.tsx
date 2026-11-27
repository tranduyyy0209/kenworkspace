"use client";

import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import { useI18n } from "@/components/i18n-provider";
import {
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { eventStartUtc } from "@/lib/calendar/event-start-utc";
import { weekdayOfYmd } from "@/lib/calendar/recurrence-dates";
import {
  WEEKDAY_PRESETS,
  type RecurrenceEnd,
  type RecurrenceRule,
  type RepeatPreset,
} from "@/lib/calendar/recurrence-types";
import type { TranslationKey } from "@/lib/i18n";
import {
  COLOR_CLASSES,
  COLOR_OPTIONS,
  DateTimeRow,
  TimeOnlyRow,
  appLocaleToBcp47,
  defaultEndFor,
  defaultStartFor,
  formatEventClockLocal,
  snapTimeToSlot,
  todayKey,
  toDateKey,
  weekdayShortLabels,
  type CalendarEvent,
  type CalendarEventInput,
  type EventColor,
} from "./calendar-shared";

type RepeatUnit = "days" | "weeks" | "months";

const WEEKDAY_PRESET_LABEL_KEYS: Record<string, TranslationKey> = {
  everyDay: "calendarRepeatPresetEveryDay",
  weekdays: "calendarRepeatPresetWeekdays",
  monWedFri: "calendarRepeatPresetMonWedFri",
  monTueWedThu: "calendarRepeatPresetMonTueWedThu",
  tueThu: "calendarRepeatPresetTueThu",
  weekend: "calendarRepeatPresetWeekend",
};

/** Weekday pill buttons in Mon→Sun display order; `days` stays 0=Sun..6=Sat
 *  internally (matches the grid's week-starts-Sunday convention). */
const MON_FIRST_ORDER = [1, 2, 3, 4, 5, 6, 0];

function RepeatConfig({
  preset,
  onPresetChange,
  interval,
  onIntervalChange,
  unit,
  onUnitChange,
  weekdays,
  onWeekdaysChange,
  endMode,
  onEndModeChange,
  endDate,
  onEndDateChange,
  endCount,
  onEndCountChange,
  minEndDate,
  bcp47,
}: {
  preset: RepeatPreset;
  onPresetChange: (p: RepeatPreset) => void;
  interval: number;
  onIntervalChange: (n: number) => void;
  unit: RepeatUnit;
  onUnitChange: (u: RepeatUnit) => void;
  weekdays: number[];
  onWeekdaysChange: (days: number[]) => void;
  endMode: "never" | "until" | "count";
  onEndModeChange: (m: "never" | "until" | "count") => void;
  endDate: string;
  onEndDateChange: (d: string) => void;
  endCount: number;
  onEndCountChange: (n: number) => void;
  minEndDate: string;
  bcp47: string;
}) {
  const { t } = useI18n();
  const weekdayLabels = weekdayShortLabels(bcp47);
  const selectCls =
    "h-9 rounded-lg border border-zinc-300 bg-white px-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100";
  return (
    <div className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t("calendarRepeatLabel")}
        </label>
        <select
          value={preset}
          onChange={(e) => onPresetChange(e.target.value as RepeatPreset)}
          className={`${selectCls} w-full`}
        >
          <option value="none">{t("calendarRepeatOptionNone")}</option>
          <option value="daily">{t("calendarRepeatOptionDaily")}</option>
          <option value="weekdays">{t("calendarRepeatOptionWeekdays")}</option>
          <option value="weekly">{t("calendarRepeatOptionWeekly")}</option>
          <option value="monthly">{t("calendarRepeatOptionMonthly")}</option>
          <option value="custom">{t("calendarRepeatOptionCustom")}</option>
        </select>
      </div>

      {preset === "custom" ? (
        <>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t("calendarRepeatEveryLabel")}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={365}
                value={interval}
                onChange={(e) =>
                  onIntervalChange(Math.max(1, Math.min(365, Number(e.target.value) || 1)))
                }
                className="h-9 w-20 rounded-lg border border-zinc-300 bg-white px-2.5 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              />
              <select
                value={unit}
                onChange={(e) => onUnitChange(e.target.value as RepeatUnit)}
                className={selectCls}
              >
                <option value="days">{t("calendarRepeatUnitDays")}</option>
                <option value="weeks">{t("calendarRepeatUnitWeeks")}</option>
                <option value="months">{t("calendarRepeatUnitMonths")}</option>
              </select>
            </div>
          </div>

          {unit === "weeks" ? (
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                {t("calendarRepeatOn")}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MON_FIRST_ORDER.map((day) => {
                  const active = weekdays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        onWeekdaysChange(
                          active
                            ? weekdays.filter((d) => d !== day)
                            : [...weekdays, day].sort((a, b) => a - b),
                        )
                      }
                      className={
                        active
                          ? "flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "flex h-8 w-8 items-center justify-center rounded-full border border-zinc-300 bg-white text-xs font-medium text-zinc-600 hover:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300"
                      }
                      aria-pressed={active}
                    >
                      {weekdayLabels[day]?.slice(0, 2)}
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {WEEKDAY_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onWeekdaysChange(p.days)}
                    className="rounded-full border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    {t(WEEKDAY_PRESET_LABEL_KEYS[p.key]!)}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="space-y-1.5 border-t border-zinc-200 pt-3 dark:border-zinc-700">
        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          {t("calendarRepeatEndLabel")}
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="radio"
              checked={endMode === "never"}
              onChange={() => onEndModeChange("never")}
              className="h-3.5 w-3.5 border-zinc-300 text-zinc-800 focus:ring-zinc-400"
            />
            {t("calendarRepeatEndNever")}
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="radio"
              checked={endMode === "until"}
              onChange={() => onEndModeChange("until")}
              className="h-3.5 w-3.5 border-zinc-300 text-zinc-800 focus:ring-zinc-400"
            />
            {t("calendarRepeatEndOnDate")}
            <input
              type="date"
              value={endDate}
              min={minEndDate}
              onChange={(e) => {
                onEndDateChange(e.target.value);
                onEndModeChange("until");
              }}
              className="h-8 rounded-lg border border-zinc-300 bg-white px-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
            <input
              type="radio"
              checked={endMode === "count"}
              onChange={() => onEndModeChange("count")}
              className="h-3.5 w-3.5 border-zinc-300 text-zinc-800 focus:ring-zinc-400"
            />
            {t("calendarRepeatEndAfter")}
            <input
              type="number"
              min={1}
              max={1000}
              value={endCount}
              onChange={(e) => {
                onEndCountChange(Math.max(1, Math.min(1000, Number(e.target.value) || 1)));
                onEndModeChange("count");
              }}
              className="h-8 w-16 rounded-lg border border-zinc-300 bg-white px-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100"
            />
            {t("calendarRepeatEndOccurrences")}
          </label>
        </div>
      </div>
    </div>
  );
}

export function EventModal({
  initialDate,
  editEvent,
  onSave,
  onUpdate,
  onClose,
}: {
  initialDate: string;
  editEvent?: CalendarEvent;
  onSave: (ev: CalendarEventInput | CalendarEventInput[]) => void;
  onUpdate: (ev: CalendarEvent) => void;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const isEdit = !!editEvent;
  const [title, setTitle] = useState(() => editEvent?.title ?? "");
  const anchorDay = editEvent?.date ?? initialDate;
  const [start, setStart] = useState(() => {
    if (editEvent?.startTime) {
      return `${editEvent.date}T${snapTimeToSlot(editEvent.startTime)}`;
    }
    if (editEvent) {
      return `${editEvent.date}T09:00`;
    }
    return defaultStartFor(initialDate);
  });
  const [end, setEnd] = useState(() => {
    if (editEvent) {
      const d = editEvent.endDate ?? editEvent.date;
      const t0 = snapTimeToSlot(
        editEvent.endTime ?? editEvent.startTime ?? "10:00",
      );
      return `${d}T${t0}`;
    }
    return defaultEndFor(defaultStartFor(initialDate));
  });
  const [note, setNote] = useState(() => editEvent?.note ?? "");
  const [color, setColor] = useState<EventColor>(
    () => editEvent?.color ?? "blue",
  );
  const [repeatPreset, setRepeatPreset] = useState<RepeatPreset>("none");
  const [customInterval, setCustomInterval] = useState(1);
  const [customUnit, setCustomUnit] = useState<RepeatUnit>("weeks");
  const [customWeekdays, setCustomWeekdays] = useState<number[]>(() => {
    const d = (editEvent?.date ?? initialDate) || initialDate;
    return [weekdayOfYmd(d)];
  });
  const [repeatEndMode, setRepeatEndMode] = useState<"never" | "until" | "count">(
    "never",
  );
  const [repeatEndDate, setRepeatEndDate] = useState("");
  const [repeatEndCount, setRepeatEndCount] = useState(10);
  const [errors, setErrors] = useState<{
    start?: string;
    end?: string;
  }>({});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const toMinutes = (dt: string) => {
    const d = new Date(`${dt}:00`);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  };
  const nowMinutes = () => new Date().getTime();
  const timedRepeatMode = repeatPreset !== "none" && !isEdit;

  /** Resolve the dropdown/custom-panel state into a concrete rule. `startDateKey`
   *  supplies the default weekday for simple "Weekly" and the min-date floor. */
  function buildRecurrenceRule(startDateKey: string): RecurrenceRule | undefined {
    if (repeatPreset === "none") return undefined;
    const end: RecurrenceEnd =
      repeatEndMode === "until" && repeatEndDate
        ? { kind: "until", date: repeatEndDate }
        : repeatEndMode === "count" && repeatEndCount > 0
          ? { kind: "count", count: repeatEndCount }
          : { kind: "never" };
    switch (repeatPreset) {
      case "daily":
        return { freq: "DAILY", interval: 1, end };
      case "weekdays":
        return { freq: "WEEKLY", interval: 1, byweekday: [1, 2, 3, 4, 5], end };
      case "weekly":
        return {
          freq: "WEEKLY",
          interval: 1,
          byweekday: [weekdayOfYmd(startDateKey)],
          end,
        };
      case "monthly":
        return { freq: "MONTHLY", interval: 1, end };
      case "custom": {
        const freq =
          customUnit === "days" ? "DAILY" : customUnit === "weeks" ? "WEEKLY" : "MONTHLY";
        return {
          freq,
          interval: Math.max(1, customInterval || 1),
          byweekday:
            freq === "WEEKLY"
              ? customWeekdays.length
                ? customWeekdays
                : [weekdayOfYmd(startDateKey)]
              : undefined,
          end,
        };
      }
      default:
        return undefined;
    }
  }

  const validate = () => {
    const errs: {
      start?: string;
      end?: string;
    } = {};
    if (timedRepeatMode) {
      const sDate = start.split("T")[0] ?? anchorDay;
      const sTime = snapTimeToSlot(start.split("T")[1]);
      const eTime = snapTimeToSlot(end.split("T")[1]);
      if (!sDate || !sTime || !eTime) {
        errs.end = t("calendarValidationEnd");
      } else if (toMinutes(`${sDate}T${eTime}`) <= toMinutes(`${sDate}T${sTime}`)) {
        errs.end = t("calendarValidationEndTime");
      }
    } else {
      if (!isEdit && toMinutes(start) < nowMinutes()) {
        errs.start = t("calendarValidationPast");
      }
      if (toMinutes(end) <= toMinutes(start)) {
        errs.end = t("calendarValidationEnd");
      }
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };
  const handleSave = (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim()) return;
    if (!validate()) return;
    const [sDate, sTimeRaw] = start.split("T");
    const [, eTimeRaw] = end.split("T");
    const sTime = snapTimeToSlot(sTimeRaw);
    const eTime = snapTimeToSlot(eTimeRaw);
    const payload: CalendarEventInput = {
      date: sDate ?? anchorDay,
      endDate: timedRepeatMode
        ? undefined
        : (end.split("T")[0] ?? anchorDay) !== (sDate ?? anchorDay)
          ? (end.split("T")[0] ?? anchorDay)
          : undefined,
      title: title.trim(),
      startTime: sTime,
      endTime: eTime,
      note: note.trim() || undefined,
      color,
    };
    if (isEdit && editEvent) {
      onUpdate({ ...payload, id: editEvent.id, isRecurring: editEvent.isRecurring });
    } else {
      const recurrence = buildRecurrenceRule(payload.date);
      // True recurrence — server stores ONE rule row and expands occurrences
      // on read; no client-side date generation or per-occurrence rows.
      onSave(recurrence ? { ...payload, recurrence } : payload);
    }
  };
  const inputCls =
    "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-zinc-400 dark:focus:ring-zinc-200/30";
  const errorCls = "mt-1 text-xs text-red-500";
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {isEdit ? t("calendarModalEditTitle") : t("calendarModalAddTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="max-h-[min(88vh,640px)] space-y-3 overflow-y-auto px-5 py-4"
          onSubmit={handleSave}
        >
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t("calendarEventName")}
            </label>
            <input
              type="text"
              placeholder={t("calendarTitlePlaceholder")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
              className={inputCls}
            />
          </div>

          {!isEdit ? (
                <RepeatConfig
                  preset={repeatPreset}
                  onPresetChange={(p) => {
                    setRepeatPreset(p);
                    setErrors({});
                    if (p !== "none") {
                      const d = start.split("T")[0] ?? anchorDay;
                      const eTime = snapTimeToSlot(end.split("T")[1] ?? "09:00");
                      setEnd(`${d}T${eTime}`);
                    }
                  }}
                  interval={customInterval}
                  onIntervalChange={setCustomInterval}
                  unit={customUnit}
                  onUnitChange={setCustomUnit}
                  weekdays={customWeekdays}
                  onWeekdaysChange={setCustomWeekdays}
                  endMode={repeatEndMode}
                  onEndModeChange={setRepeatEndMode}
                  endDate={repeatEndDate}
                  onEndDateChange={setRepeatEndDate}
                  endCount={repeatEndCount}
                  onEndCountChange={setRepeatEndCount}
                  minEndDate={start.split("T")[0] ?? anchorDay}
                  bcp47={appLocaleToBcp47(locale)}
                />
              ) : null}

              {timedRepeatMode ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                      {t("calendarRepeatAnchorDate")}
                    </label>
                    <DateTimeRow
                      dateLabel={t("calendarFieldDate")}
                      timeLabel={t("calendarFieldTime")}
                      value={start}
                      onChange={(v) => {
                        const d = v.split("T")[0] ?? anchorDay;
                        const eTime = snapTimeToSlot(end.split("T")[1] ?? "09:00");
                        setStart(v);
                        setEnd(`${d}T${eTime}`);
                        setErrors((er) => ({ ...er, start: undefined, end: undefined }));
                      }}
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-4">
                    <TimeOnlyRow
                      timeLabel={t("calendarLabelEndTime")}
                      value={end.split("T")[1] ?? "09:00"}
                      minTime={snapTimeToSlot(start.split("T")[1])}
                      onChange={(eTime) => {
                        const d = start.split("T")[0] ?? anchorDay;
                        setEnd(`${d}T${snapTimeToSlot(eTime)}`);
                        setErrors((er) => ({ ...er, end: undefined }));
                      }}
                    />
                  </div>
                  {errors.end && <p className={errorCls}>{errors.end}</p>}
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                      {t("calendarLabelStart")}
                    </label>
                    <DateTimeRow
                      dateLabel={t("calendarFieldDate")}
                      timeLabel={t("calendarFieldTime")}
                      value={start}
                      onChange={(v) => {
                        setStart(v);
                        if (v >= end) setEnd(defaultEndFor(v));
                        setErrors((er) => ({ ...er, start: undefined }));
                      }}
                    />
                    {errors.start && <p className={errorCls}>{errors.start}</p>}
                  </div>
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-zinc-800 dark:text-zinc-200">
                      {t("calendarLabelEnd")}
                    </label>
                    <DateTimeRow
                      dateLabel={t("calendarFieldDate")}
                      timeLabel={t("calendarFieldTime")}
                      value={end}
                      min={start}
                      onChange={(v) => {
                        setEnd(v);
                        setErrors((er) => ({ ...er, end: undefined }));
                      }}
                    />
                    {errors.end && <p className={errorCls}>{errors.end}</p>}
                  </div>
                </>
              )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t("calendarNotesLabel")}{" "}
              <span className="font-normal text-zinc-400">
                {t("calendarNotesOptional")}
              </span>
            </label>
            <textarea
              placeholder={t("calendarNotesPlaceholder")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className={`${inputCls} resize-none`}
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t("calendarColorLabel")}
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={[
                    "h-7 w-7 rounded-full transition-transform",
                    COLOR_CLASSES[c].dot,
                    color === c
                      ? "scale-110 ring-2 ring-offset-2 ring-zinc-500 dark:ring-zinc-300 dark:ring-offset-zinc-900"
                      : "opacity-80 hover:opacity-100 hover:scale-105",
                  ].join(" ")}
                />
              ))}
            </div>
          </div>

          <div className="flex gap-3 border-t border-zinc-200 pt-4 dark:border-zinc-700">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-zinc-300 py-2.5 text-sm font-medium text-zinc-700 transition hover:bg-zinc-100 active:scale-[0.99] dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {t("calendarCancel")}
            </button>
            <button
              type="submit"
              disabled={!title.trim()}
              className="flex-[1.15] rounded-xl bg-zinc-900 py-3 text-sm font-bold text-white shadow-lg shadow-zinc-900/20 transition hover:bg-zinc-800 hover:shadow-xl hover:shadow-zinc-800/30 active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:font-semibold disabled:text-zinc-500 disabled:shadow-none dark:disabled:bg-zinc-600 dark:disabled:text-zinc-400"
            >
              {t("calendarSave")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
function nextDay(dateKey: string): string {
  const d = new Date(dateKey + "T12:00:00");
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function formatEventRange(
  ev: CalendarEvent,
  bcp47: string,
  displayTz: string,
): string {
  const fmt = (dk: string) =>
    new Date(dk + "T12:00:00").toLocaleDateString(bcp47, {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  const startStr = fmt(ev.date);
  const evEndDate = ev.endDate ?? ev.date;
  const isSameDay = ev.date === evEndDate;
  if (!ev.startTime) {
    return isSameDay ? startStr : `${startStr} – ${fmt(evEndDate)}`;
  }
  const startLabel = formatEventClockLocal(ev.date, ev.startTime, displayTz);
  const endLabel = ev.endTime
    ? formatEventClockLocal(ev.endDate ?? ev.date, ev.endTime, displayTz)
    : "";
  if (isSameDay) {
    if (ev.endTime) return `${startStr} ${startLabel} – ${endLabel}`;
    return `${startStr} · ${startLabel}`;
  }
  const endDateStr = fmt(evEndDate);
  const endTimeStr = ev.endTime ? ` ${endLabel}` : "";
  return `${startStr} ${startLabel} – ${endDateStr}${endTimeStr}`;
}
type EventStatus = "ended" | "today" | "upcoming";
/** Uses real UTC instants for timed events so status matches device clock and push reminders (storage wall ≠ local wall). */
function getEventStatus(ev: CalendarEvent): EventStatus {
  const today = todayKey();
  const evEnd = ev.endDate ?? ev.date;
  if (!ev.startTime) {
    if (evEnd < today) return "ended";
    if (ev.date > today) return "upcoming";
    return "today";
  }
  if (evEnd < today) return "ended";
  if (ev.date > today) return "upcoming";

  const startUtc = eventStartUtc(ev.date, ev.startTime);
  if (!startUtc || Number.isNaN(startUtc.getTime())) return "upcoming";
  const nowMs = Date.now();
  const startMs = startUtc.getTime();

  let endMs: number | null = null;
  if (ev.endTime) {
    const endUtc = eventStartUtc(ev.endDate ?? ev.date, ev.endTime);
    if (endUtc && !Number.isNaN(endUtc.getTime())) endMs = endUtc.getTime();
  }

  if (endMs != null && nowMs >= endMs) return "ended";
  if (nowMs < startMs) return "upcoming";
  return "today";
}
const STATUS_BADGE: Record<EventStatus, string> = {
  ended: "bg-zinc-100 text-zinc-500 dark:bg-zinc-700 dark:text-zinc-400",
  today: "bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300",
  upcoming:
    "bg-green-100 text-green-600 dark:bg-green-900/40 dark:text-green-300",
};
function eventStatusLabel(
  t: (key: TranslationKey) => string,
  status: EventStatus,
): string {
  switch (status) {
    case "ended":
      return t("calendarStatusEnded");
    case "today":
      return t("calendarStatusInProgress");
    case "upcoming":
      return t("calendarStatusUpcoming");
  }
}
function weekBoundsFromToday(todayK: string): {
  weekStart: string;
  weekEnd: string;
} {
  const d = new Date(todayK + "T12:00:00");
  const day = d.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(d);
  monday.setDate(d.getDate() + mondayOffset);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    weekStart: toDateKey(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate(),
    ),
    weekEnd: toDateKey(
      sunday.getFullYear(),
      sunday.getMonth(),
      sunday.getDate(),
    ),
  };
}
function listTouchesToday(ev: CalendarEvent, todayK: string): boolean {
  const end = ev.endDate ?? ev.date;
  return ev.date <= todayK && end >= todayK;
}
type ModalListGroup = "today" | "thisWeek" | "upcoming" | "past";
function groupEventForModalList(
  ev: CalendarEvent,
  todayK: string,
): ModalListGroup {
  const st = getEventStatus(ev);
  if (st === "ended") return "past";
  if (listTouchesToday(ev, todayK)) return "today";
  const { weekStart, weekEnd } = weekBoundsFromToday(todayK);
  if (ev.date >= weekStart && ev.date <= weekEnd) return "thisWeek";
  return "upcoming";
}
const MODAL_GROUP_ORDER: ModalListGroup[] = [
  "today",
  "thisWeek",
  "upcoming",
  "past",
];
export function AllEventsModal({
  events,
  onDelete,
  onEdit,
  onDayClick,
  onClose,
  displayTz,
}: {
  events: CalendarEvent[];
  onDelete: (id: string) => void;
  onEdit: (ev: CalendarEvent) => void;
  onDayClick: (date: string) => void;
  onClose: () => void;
  displayTz: string;
}) {
  const { t, locale } = useI18n();
  const bcp47 = appLocaleToBcp47(locale);
  const todayK = todayKey();
  const [query, setQuery] = useState("");
  const [colorFilter, setColorFilter] = useState<EventColor | "all">("all");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    const dateMatch = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : null;
    return [...events]
      .filter((ev) => {
        if (colorFilter !== "all" && ev.color !== colorFilter) return false;
        if (!q) return true;
        if (
          dateMatch &&
          (ev.date === dateMatch ||
            (ev.endDate && ev.endDate >= dateMatch && ev.date <= dateMatch))
        )
          return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          (ev.note ?? "").toLowerCase().includes(q) ||
          ev.date.includes(q) ||
          (ev.endDate ?? "").includes(q)
        );
      })
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0
          ? d
          : (a.startTime ?? "").localeCompare(b.startTime ?? "");
      });
  }, [events, query, colorFilter]);
  const grouped = useMemo(() => {
    const buckets: Record<ModalListGroup, CalendarEvent[]> = {
      today: [],
      thisWeek: [],
      upcoming: [],
      past: [],
    };
    for (const ev of filtered) {
      buckets[groupEventForModalList(ev, todayK)].push(ev);
    }
    return buckets;
  }, [filtered, todayK]);
  const groupTitle = (g: ModalListGroup) => {
    switch (g) {
      case "today":
        return t("calendarGroupToday");
      case "thisWeek":
        return t("calendarGroupThisWeek");
      case "upcoming":
        return t("calendarGroupUpcomingLater");
      case "past":
        return t("calendarGroupPast");
    }
  };
  const hasAny = filtered.length > 0;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-700">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t("calendarAllSavedEventsTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <input
            type="text"
            placeholder={t("calendarSearchPlaceholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            autoFocus
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
              {t("calendarFilterColor")}
            </span>
            <button
              type="button"
              onClick={() => setColorFilter("all")}
              className={[
                "rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 transition",
                colorFilter === "all"
                  ? "bg-blue-600 text-white ring-blue-600"
                  : "bg-zinc-100 text-zinc-600 ring-zinc-200 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-600",
              ].join(" ")}
            >
              {t("calendarAllColors")}
            </button>
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColorFilter(c)}
                className={[
                  "h-6 w-6 rounded-full ring-2 ring-offset-1 transition dark:ring-offset-zinc-900",
                  COLOR_CLASSES[c].dot,
                  colorFilter === c
                    ? "ring-zinc-900 dark:ring-zinc-100"
                    : "ring-transparent opacity-80 hover:opacity-100",
                ].join(" ")}
              />
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {!hasAny ? (
            <p className="py-12 text-center text-sm text-zinc-400">
              {query || colorFilter !== "all"
                ? t("calendarSearchNoResults")
                : t("calendarSearchEmpty")}
            </p>
          ) : (
            <div className="pb-2">
              {MODAL_GROUP_ORDER.map((g) => {
                const list = grouped[g];
                if (list.length === 0) return null;
                return (
                  <div key={g}>
                    <div className="sticky top-0 z-[1] border-b border-zinc-200 bg-white/95 px-4 py-2.5 text-sm font-bold text-zinc-800 backdrop-blur-sm dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-100">
                      {groupTitle(g)}
                    </div>
                    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                      {list.map((ev) => {
                        const status = getEventStatus(ev);
                        return (
                          <li
                            key={ev.id}
                            className={`group flex gap-3 border-l-[5px] py-3.5 pl-3 pr-4 transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/60 ${COLOR_CLASSES[ev.color].border}`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onDayClick(ev.date);
                                onClose();
                              }}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex flex-wrap items-start gap-2">
                                <span className="text-[15px] font-bold leading-snug text-zinc-900 dark:text-zinc-50">
                                  {ev.title}
                                </span>
                                <span
                                  className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_BADGE[status]}`}
                                >
                                  {eventStatusLabel(t, status)}
                                </span>
                              </div>
                              <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                                {formatEventRange(ev, bcp47, displayTz)}
                              </p>
                              {ev.note && (
                                <p className="mt-2 line-clamp-2 text-xs text-zinc-400 dark:text-zinc-500">
                                  {ev.note}
                                </p>
                              )}
                            </button>
                            <div className="flex shrink-0 items-start gap-1 pt-0.5 opacity-60 transition group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => {
                                  onEdit(ev);
                                  onClose();
                                }}
                                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-blue-600 dark:hover:bg-zinc-700 dark:hover:text-blue-400"
                                aria-label="Edit"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(ev.id)}
                                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-red-600 dark:hover:bg-zinc-700 dark:hover:text-red-400"
                                aria-label="Delete"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
