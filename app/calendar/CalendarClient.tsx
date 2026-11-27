"use client";
import React from "react";
import { CalendarPushSettings } from "@/components/calendar-push-settings";
import { useI18n } from "@/components/i18n-provider";
import { Tooltip } from "@/components/ui/Tooltip";
import { authFetch, useAuth } from "@/lib/auth-context";
import {
  appZonedDate,
  getAppTimeZone,
} from "@/lib/app-timezone";
import {
  findSeriesSiblingIds,
} from "@/lib/calendar-recurrence";
import type { RecurrenceEditScope } from "@/lib/calendar/recurrence-types";
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  List,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import dynamic from "next/dynamic";
import {
  COLOR_CLASSES,
  appLocaleToBcp47,
  browserTimeZone,
  formatEventClockLocal,
  formatMonthLongYear,
  generateCalendarWeeks,
  monthShortLabels,
  todayKey,
  toDateKey,
  weekdayShortLabels,
  type CalendarEvent,
  type CalendarEventInput,
  type EventColor,
} from "./calendar-shared";

const EventModal = dynamic(
  () => import("./calendar-event-modals").then((m) => m.EventModal),
  { ssr: false },
);
const AllEventsModal = dynamic(
  () => import("./calendar-event-modals").then((m) => m.AllEventsModal),
  { ssr: false },
);

export function CalendarClient() {
  const { t, locale } = useI18n();
  const bcp47 = useMemo(() => appLocaleToBcp47(locale), [locale]);
  const displayTz = useMemo(() => browserTimeZone(), []);
  const weekdays = useMemo(() => weekdayShortLabels(bcp47), [bcp47]);
  const monthsShort = useMemo(() => monthShortLabels(bcp47), [bcp47]);
  const { user, isLoading: authLoading } = useAuth();
  const appNow = appZonedDate(new Date(), getAppTimeZone());
  const [year, setYear] = useState(appNow.getFullYear());
  const [month, setMonth] = useState(appNow.getMonth());
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    todayKey(),
  );
  const [showEventModal, setShowEventModal] = useState(false);
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [addModalDate, setAddModalDate] = useState(todayKey());
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | undefined>(
    undefined,
  );
  const [loading, setLoading] = useState(true);
  const [previewDateKey, setPreviewDateKey] = useState<string | null>(null);
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
  const [pulseDateKey, setPulseDateKey] = useState<string | null>(null);
  const pulseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [quickAddDate, setQuickAddDate] = useState<string | null>(null);
  const [quickTitle, setQuickTitle] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const calStart = useMemo(() => {
    const d = appZonedDate(new Date(), getAppTimeZone());
    d.setMonth(d.getMonth() - 2);
    d.setDate(1);
    return { year: d.getFullYear(), month: d.getMonth() };
  }, []);
  const allWeeks = useMemo(
    () => generateCalendarWeeks(calStart.year, calStart.month, 24),
    [calStart],
  );
  /** Bounds the server's recurrence expansion to exactly what's rendered —
   *  a "never ends" series still costs nothing beyond this window. */
  const fetchRange = useMemo(() => {
    const start = new Date(calStart.year, calStart.month, 1);
    const end = new Date(calStart.year, calStart.month + 24, 0);
    return {
      from: toDateKey(start.getFullYear(), start.getMonth(), start.getDate()),
      to: toDateKey(end.getFullYear(), end.getMonth(), end.getDate()),
    };
  }, [calStart]);
  const fetchEvents = useCallback(() => {
    authFetch(`/api/calendar?from=${fetchRange.from}&to=${fetchRange.to}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setEvents(data);
        else setEvents([]);
      })
      .catch(() => setEvents([]))
      .finally(() => setLoading(false));
  }, [fetchRange]);
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setEvents([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setEvents([]);
    fetchEvents();
  }, [user?.id, authLoading, fetchEvents]);
  /** Poll gently — reduces Supabase load vs 1-min polling when calendar stays open. */
  const CALENDAR_POLL_MS = 30 * 60 * 1000;
  useEffect(() => {
    if (!user?.id) return;
    const interval = setInterval(fetchEvents, CALENDAR_POLL_MS);
    let visDebounce: ReturnType<typeof setTimeout> | null = null;
    const onVisibility = () => {
      if (
        typeof document === "undefined" ||
        document.visibilityState !== "visible"
      )
        return;
      if (visDebounce) clearTimeout(visDebounce);
      visDebounce = setTimeout(() => {
        visDebounce = null;
        fetchEvents();
      }, 400);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      if (visDebounce) clearTimeout(visDebounce);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchEvents, user?.id]);
  const scrollToDateKey = useCallback(
    (dk: string, behavior: ScrollBehavior = "smooth") => {
      const el = scrollRef.current?.querySelector(`[data-date="${dk}"]`);
      if (el) el.scrollIntoView({ behavior, block: "center" });
    },
    [],
  );
  /** Sau khi lưới lịch thật mount (hết loading), luôn cuộn + chọn đúng hôm nay — tránh scroll lúc skeleton không có data-date. */
  useEffect(() => {
    if (authLoading || loading) return;
    const dk = todayKey();
    const d = appZonedDate(new Date(), getAppTimeZone());
    setSelectedDate(dk);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
    const snap = () => scrollToDateKey(dk, "auto");
    snap();
    const t0 = window.setTimeout(snap, 0);
    const t1 = window.setTimeout(snap, 80);
    const t2 = window.setTimeout(snap, 250);
    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [authLoading, loading, scrollToDateKey]);
  const eventsByDate = useMemo(() => {
    const map: Record<string, CalendarEvent[]> = {};
    for (const ev of events) {
      const evEnd = ev.endDate ?? ev.date;
      let cur = ev.date;
      let guard = 0;
      while (cur <= evEnd && guard < 366) {
        if (!map[cur]) map[cur] = [];
        map[cur].push(ev);
        const [y, m, d] = cur.split("-").map(Number);
        const next = new Date(y, m - 1, d + 1);
        cur = toDateKey(next.getFullYear(), next.getMonth(), next.getDate());
        guard++;
      }
    }
    return map;
  }, [events]);
  const goToToday = () => {
    const t = todayKey();
    const d = appZonedDate(new Date(), getAppTimeZone());
    setSelectedDate(t);
    setYear(d.getFullYear());
    setMonth(d.getMonth());
    scrollToDateKey(t);
  };
  const openDay = useCallback(
    (dateKey: string) => {
      setSelectedDate(dateKey);
      const [y, m] = dateKey.split("-").map(Number);
      setYear(y);
      setMonth(m - 1);
      scrollToDateKey(dateKey);
    },
    [scrollToDateKey],
  );
  const triggerDayPulse = useCallback((dk: string) => {
    setPulseDateKey(dk);
    if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = setTimeout(() => {
      setPulseDateKey(null);
      pulseTimerRef.current = null;
    }, 420);
  }, []);
  useEffect(
    () => () => {
      if (pulseTimerRef.current) clearTimeout(pulseTimerRef.current);
    },
    [],
  );
  const handleCalendarDayClick = useCallback(
    (dk: string) => {
      openDay(dk);
      triggerDayPulse(dk);
    },
    [openDay, triggerDayPulse],
  );
  const openAddModal = (dateKey: string) => {
    setEditingEvent(undefined);
    setAddModalDate(dateKey);
    setShowEventModal(true);
  };
  const openEditModal = (ev: CalendarEvent) => {
    setEditingEvent(ev);
    setAddModalDate(ev.date);
    setShowEventModal(true);
  };
  const notify = (msg: string) =>
    toast.success(msg, { containerId: "cal", position: "top-center" });
  const saveEvent = async (ev: CalendarEventInput | CalendarEventInput[]) => {
    setShowEventModal(false);
    try {
      const payload = Array.isArray(ev) ? { events: ev } : ev;
      const res = await authFetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      const createdList: CalendarEvent[] = Array.isArray(json) ? json : [json];
      if (createdList.length === 0) return;
      setEvents((prev) => [...prev, ...createdList]);
      openDay(createdList[0]!.date);
      notify(
        t("calendarToastAdded").replace(
          "{title}",
          createdList.length === 1
            ? createdList[0]!.title
            : `${createdList[0]!.title} (+${createdList.length - 1})`,
        ),
      );
      // A brand-new recurring series only returns its first occurrence —
      // refetch to pull in the rest of the expansion within the viewed range.
      if (!Array.isArray(ev) && ev.recurrence) {
        void fetchEvents();
      }
    } catch {
      toast.error(t("calendarErrorSave"), {
        containerId: "cal",
        position: "top-center",
      });
    }
  };
  const [editScopePrompt, setEditScopePrompt] = useState<CalendarEvent | null>(
    null,
  );
  const performUpdate = async (
    ev: CalendarEvent,
    scope?: RecurrenceEditScope,
  ) => {
    try {
      const body = scope ? { ...ev, scope } : ev;
      const res = await authFetch(`/api/calendar/${encodeURIComponent(ev.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const updated: CalendarEvent = await res.json();
      if (!scope || scope === "this") {
        setEvents((prev) =>
          prev.map((e) => (e.id === ev.id ? updated : e)),
        );
      } else {
        // "all"/"following" can reshape many occurrences (or split the
        // series under a new id) — simplest correct move is a full refresh.
        void fetchEvents();
      }
      openDay(updated.date);
      notify(t("calendarToastUpdated").replace("{title}", updated.title));
    } catch {
      toast.error(t("calendarErrorUpdate"), {
        containerId: "cal",
        position: "top-center",
      });
    }
  };
  const updateEvent = async (ev: CalendarEvent) => {
    setShowEventModal(false);
    if (ev.isRecurring) {
      setEditScopePrompt(ev);
      return;
    }
    void performUpdate(ev);
  };
  const [deletePrompt, setDeletePrompt] = useState<{
    ev: CalendarEvent;
    ids: string[];
  } | null>(null);
  const [recurringDeletePrompt, setRecurringDeletePrompt] =
    useState<CalendarEvent | null>(null);
  const [resetPrompt, setResetPrompt] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const performResetAll = async () => {
    setResetBusy(true);
    try {
      const res = await authFetch("/api/calendar/reset", { method: "POST" });
      if (!res.ok) throw new Error("reset_failed");
      const data = (await res.json()) as { deleted?: number };
      const n = data.deleted ?? events.length;
      setEvents([]);
      setSelectedDate(todayKey());
      setShowAllEvents(false);
      notify(t("calendarToastResetAll").replace("{n}", String(n)));
    } catch {
      toast.error(t("calendarErrorResetAll"), {
        containerId: "cal",
        position: "top-center",
      });
    } finally {
      setResetBusy(false);
      setResetPrompt(false);
    }
  };

  const performDelete = async (
    ev: CalendarEvent,
    scope: "one" | "all",
    ids: string[],
  ) => {
    setEvents((prev) => prev.filter((e) => !ids.includes(e.id)));
    try {
      if (scope === "all" && ids.length > 1) {
        const res = await authFetch("/api/calendar/delete-series", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ eventId: ev.id, scope: "all" }),
        });
        if (!res.ok) throw new Error("delete_series_failed");
        const data = (await res.json()) as { deleted?: number };
        const n = data.deleted ?? ids.length;
        notify(
          t("calendarToastSeriesDeleted")
            .replace("{title}", ev.title)
            .replace("{n}", String(n)),
        );
      } else {
        await authFetch(`/api/calendar/${ev.id}`, { method: "DELETE" });
        notify(t("calendarToastDeleted").replace("{title}", ev.title));
      }
    } catch {
      setEvents((prev) => {
        const have = new Set(prev.map((e) => e.id));
        const restore = events.filter((e) => ids.includes(e.id) && !have.has(e.id));
        return [...prev, ...restore];
      });
      toast.error(t("calendarErrorDelete"), {
        containerId: "cal",
        position: "top-center",
      });
    }
  };

  const performRecurringDelete = async (
    ev: CalendarEvent,
    scope: RecurrenceEditScope,
  ) => {
    setRecurringDeletePrompt(null);
    setEvents((prev) => prev.filter((e) => e.id !== ev.id));
    try {
      await authFetch(`/api/calendar/${encodeURIComponent(ev.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope }),
      });
      notify(t("calendarToastDeleted").replace("{title}", ev.title));
      if (scope !== "this") {
        // "following"/"all" can remove or reshape many occurrences at once.
        void fetchEvents();
      }
    } catch {
      toast.error(t("calendarErrorDelete"), {
        containerId: "cal",
        position: "top-center",
      });
      void fetchEvents();
    }
  };

  const requestDelete = (id: string) => {
    const ev = events.find((e) => e.id === id);
    if (!ev) return;
    if (ev.isRecurring) {
      setRecurringDeletePrompt(ev);
      return;
    }
    const ids = findSeriesSiblingIds(ev, events);
    if (ids.length <= 1) {
      void performDelete(ev, "one", [id]);
      return;
    }
    setDeletePrompt({ ev, ids });
  };
  useEffect(() => {
    if (!quickAddDate) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setQuickAddDate(null);
        setQuickTitle("");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [quickAddDate]);
  const saveQuickEvent = async () => {
    const title = quickTitle.trim();
    const dateKey = quickAddDate;
    if (!title || !dateKey) return;
    setQuickAddDate(null);
    setQuickTitle("");
    try {
      const res = await authFetch("/api/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          date: dateKey,
          color: "blue",
        }),
      });
      const created: CalendarEvent = await res.json();
      setEvents((prev) => [...prev, created]);
      openDay(created.date);
      notify(t("calendarToastAdded").replace("{title}", created.title));
    } catch {
      toast.error(t("calendarErrorSave"), {
        containerId: "cal",
        position: "top-center",
      });
    }
  };
  const today = todayKey();
  const selectedEvents = selectedDate ? (eventsByDate[selectedDate] ?? []) : [];
  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6">
        <div className="h-12 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800" />
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="grid grid-cols-7 border-b border-zinc-100 dark:border-zinc-800">
              {Array.from({ length: 7 }, (_, i) => (
                <div key={i} className="py-2">
                  <div className="mx-auto h-3 w-8 animate-pulse rounded bg-zinc-200 dark:bg-zinc-700" />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-px bg-zinc-200 p-px dark:bg-zinc-700">
              {Array.from({ length: 35 }, (_, i) => (
                <div
                  key={i}
                  className="min-h-[88px] animate-pulse bg-zinc-50 dark:bg-zinc-900/80"
                />
              ))}
            </div>
          </div>
          <div className="space-y-4">
            <div className="h-48 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800" />
            <div className="h-64 animate-pulse rounded-2xl bg-zinc-200/80 dark:bg-zinc-800" />
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <select
              value={month}
              onChange={(e) => {
                const m = Number(e.target.value);
                setMonth(m);
                scrollToDateKey(`${year}-${String(m + 1).padStart(2, "0")}-01`);
              }}
              className="h-9 appearance-none rounded-lg border border-zinc-200 bg-zinc-50 pl-3 pr-7 text-sm font-medium text-zinc-800 outline-none focus:border-zinc-400 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              {monthsShort.map((m, i) => (
                <option key={i} value={i}>
                  {m}
                </option>
              ))}
            </select>
            <ChevronRight className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 rotate-90 text-zinc-400" />
          </div>

          <button
            type="button"
            onClick={goToToday}
            className="h-9 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            {t("calendarToday")}
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => {
                document
                  .getElementById("calendar-push-settings")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              title={t("calendarPushOpenSettings")}
            >
              <Bell className="h-4 w-4 shrink-0" aria-hidden />
              <span className="max-sm:sr-only">{t("calendarPushOpenSettings")}</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => openAddModal(selectedDate ?? todayKey())}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            {t("calendarAddEvent")}
          </button>

          <button
            type="button"
            onClick={() => setShowAllEvents(true)}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <List className="h-4 w-4" />
            {t("calendarAllEvents")}
          </button>

          {user && events.length > 0 ? (
            <button
              type="button"
              onClick={() => setResetPrompt(true)}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-sm font-medium text-red-700 hover:bg-red-100 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/60"
            >
              <Trash2 className="h-4 w-4" />
              {t("calendarResetAll")}
            </button>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const y = year - 1;
              setYear(y);
              scrollToDateKey(`${y}-${String(month + 1).padStart(2, "0")}-01`);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[3rem] text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {year}
          </span>
          <button
            type="button"
            onClick={() => {
              const y = year + 1;
              setYear(y);
              scrollToDateKey(`${y}-${String(month + 1).padStart(2, "0")}-01`);
            }}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="sticky top-0 z-10 grid grid-cols-7 border-b border-zinc-300 bg-zinc-50/80 dark:border-zinc-600 dark:bg-zinc-900">
            {weekdays.map((d) => (
              <div
                key={d}
                className="py-2 text-center text-xs font-semibold text-zinc-500 dark:text-zinc-400"
              >
                {d}
              </div>
            ))}
          </div>

          <div
            ref={scrollRef}
            className="max-h-[calc(100vh-13rem)] overflow-y-auto"
          >
            <div className="grid grid-cols-7">
              {allWeeks.map((week) =>
                week.map((cell, ci) => {
                  const { dateKey, day, month: cm, year: cy } = cell;
                  const dayEvents = eventsByDate[dateKey] ?? [];
                  const isToday = dateKey === today;
                  const isSelected = dateKey === selectedDate;
                  const isPast = dateKey < today;
                  const isLastCol = ci === 6;
                  const visible = dayEvents.slice(0, 3);
                  const overflow = dayEvents.length - visible.length;
                  const isMonthStart = day === 1;
                  const isPreviewed = previewDateKey === dateKey;
                  const pillTone = (c: EventColor, faded: boolean) => {
                    const cls = COLOR_CLASSES[c];
                    const base = faded ? cls.barMuted : cls.bar;
                    const txt = c === "lime" ? "text-zinc-950" : "text-white";
                    return `${base} ${txt}`;
                  };
                  return (
                    <div
                      key={dateKey}
                      data-date={dateKey}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleCalendarDayClick(dateKey)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleCalendarDayClick(dateKey);
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openAddModal(dateKey);
                      }}
                      className={[
                        "group relative flex min-h-[96px] cursor-pointer flex-col gap-0 text-left outline-none transition-[background-color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900 active:bg-blue-100/50 dark:active:bg-blue-950/40",
                        "border-b border-r border-zinc-300 dark:border-zinc-600",
                        isLastCol ? "border-r-0" : "",
                        isToday
                          ? "z-[1] bg-blue-100/95 shadow-inner ring-2 ring-inset ring-blue-500/85 hover:bg-blue-200/90 dark:bg-blue-950/45 dark:ring-blue-400/75 dark:hover:bg-blue-900/50"
                          : "",
                        pulseDateKey === dateKey
                          ? "z-[2] ring-2 ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900"
                          : "",
                        isPreviewed && pulseDateKey !== dateKey
                          ? "ring-2 ring-inset ring-blue-400/55 dark:ring-blue-500/40"
                          : "",
                        isPast && !isToday
                          ? "bg-zinc-50/90 hover:bg-zinc-100 dark:bg-zinc-900/75 dark:hover:bg-zinc-800/85"
                          : isSelected && !isToday
                            ? "bg-blue-50/95 ring-1 ring-inset ring-blue-300/70 dark:bg-blue-950/35 dark:ring-blue-700/50"
                            : !isToday
                              ? "hover:bg-sky-50/90 hover:ring-1 hover:ring-inset hover:ring-sky-200/80 dark:hover:bg-zinc-800/75 dark:hover:ring-zinc-500/40"
                              : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <button
                        type="button"
                        className="absolute right-1 top-1 z-[1] flex h-6 w-6 items-center justify-center rounded-md border border-zinc-200/80 bg-white/95 text-zinc-500 opacity-0 shadow-sm transition hover:border-blue-300 hover:text-blue-600 group-hover:opacity-100 dark:border-zinc-600 dark:bg-zinc-800/95 dark:text-zinc-400 dark:hover:border-blue-500"
                        aria-label={t("calendarQuickAddTitle")}
                        onClick={(e) => {
                          e.stopPropagation();
                          setQuickAddDate(dateKey);
                          setQuickTitle("");
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>

                      <div className="px-2 pt-2 pb-0.5">
                        <span
                          className={[
                            "flex items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                            isToday
                              ? "h-8 w-8 bg-blue-600 text-white shadow-md shadow-blue-600/25 ring-2 ring-blue-400/80 ring-offset-2 ring-offset-white dark:ring-offset-zinc-900"
                              : isPast
                                ? "h-7 w-7 text-zinc-400 dark:text-zinc-600"
                                : isSelected
                                  ? "h-7 w-7 bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-200"
                                  : "h-7 w-7 text-zinc-800 group-hover:bg-zinc-200/80 dark:text-zinc-200 dark:group-hover:bg-zinc-700/70",
                          ].join(" ")}
                        >
                          {day}
                        </span>
                        {isMonthStart && (
                          <span className="mt-0.5 block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                            {formatMonthLongYear(bcp47, cy, cm)}
                          </span>
                        )}
                      </div>

                      <div
                        className="flex w-full flex-col gap-0.5 pb-1"
                        onMouseLeave={() => setHoveredEventId(null)}
                      >
                        {visible.map((ev) => {
                          const evEnd = ev.endDate ?? ev.date;
                          const isStart = ev.date === dateKey;
                          const isEnd = evEnd === dateKey;
                          const isMultiDay = ev.date !== evEnd;
                          const faded = isPast;
                          if (!isMultiDay) {
                            return (
                              <div
                                key={ev.id}
                                role="presentation"
                                onMouseEnter={() => setHoveredEventId(ev.id)}
                                className={`mx-2 flex cursor-default items-center gap-0.5 truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold leading-5 ${pillTone(ev.color, faded)}`}
                              >
                                <MapPin
                                  className="h-2.5 w-2.5 shrink-0 opacity-90"
                                  aria-hidden
                                />
                                <span className="truncate">{ev.title}</span>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={ev.id}
                              role="presentation"
                              onMouseEnter={() => setHoveredEventId(ev.id)}
                              className={`flex cursor-default items-center gap-0.5 truncate text-[11px] font-semibold leading-5 ${pillTone(ev.color, faded)}`}
                              style={{
                                marginLeft: isStart ? "8px" : "0",
                                marginRight: isEnd ? "8px" : "0",
                                paddingLeft: "6px",
                                borderRadius: `${isStart ? "6px" : "0"} ${isEnd ? "6px" : "0"} ${isEnd ? "6px" : "0"} ${isStart ? "6px" : "0"}`,
                              }}
                            >
                              {isStart ? (
                                <>
                                  <MapPin
                                    className="h-2.5 w-2.5 shrink-0 opacity-90"
                                    aria-hidden
                                  />
                                  <span className="truncate">{ev.title}</span>
                                </>
                              ) : (
                                "\u00A0"
                              )}
                            </div>
                          );
                        })}
                        {overflow > 0 && (
                          <span className="px-2 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                            {t("calendarEventsMore").replace(
                              "{n}",
                              String(overflow),
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        </div>

        <div className="sticky top-4 flex max-h-[calc(100vh-6rem)] flex-col gap-4 overflow-y-auto pb-2 pr-0.5">
          {user ? <CalendarPushSettings /> : null}
          {selectedDate ? (
            <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    {new Date(selectedDate + "T12:00:00").toLocaleDateString(
                      bcp47,
                      { weekday: "long", month: "long", day: "numeric" },
                    )}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {selectedEvents.length === 1
                      ? t("calendarEventCountOne")
                      : t("calendarEventCountMany").replace(
                          "{n}",
                          String(selectedEvents.length),
                        )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2 p-4">
                {selectedEvents.length === 0 && (
                  <p className="py-4 text-center text-sm text-zinc-400 dark:text-zinc-500">
                    {t("calendarSidebarEmpty")}
                  </p>
                )}
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className={`flex items-start gap-3 rounded-xl border-l-4 bg-zinc-50 px-3 py-2.5 transition-shadow dark:bg-zinc-800/60 ${COLOR_CLASSES[ev.color].border} ${hoveredEventId === ev.id ? "bg-blue-50 ring-2 ring-blue-400/50 ring-offset-1 dark:bg-blue-950/40 dark:ring-blue-500/45" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                        {ev.title}
                      </p>
                      {(ev.startTime || ev.endTime) && (
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                          <Clock className="h-3 w-3" />
                          {ev.startTime &&
                            formatEventClockLocal(
                              ev.date,
                              ev.startTime,
                              displayTz,
                            )}
                          {ev.startTime && ev.endTime && " – "}
                          {ev.endTime &&
                            formatEventClockLocal(
                              ev.endDate ?? ev.date,
                              ev.endTime,
                              displayTz,
                            )}
                        </p>
                      )}
                      {ev.note && (
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2">
                          {ev.note}
                        </p>
                      )}
                    </div>
                    <div className="mt-0.5 flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(ev)}
                        className="text-zinc-400 hover:text-blue-500 dark:hover:text-blue-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDelete(ev.id)}
                        className="text-zinc-400 hover:text-red-500 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => openAddModal(selectedDate)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-300 py-2.5 text-sm font-medium text-zinc-500 transition hover:border-zinc-400 hover:text-zinc-700 dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-200"
                >
                  <Plus className="h-4 w-4" />
                  {t("calendarSidebarAdd")}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-zinc-200 py-12 text-center dark:border-zinc-800">
              <CalendarDays className="h-8 w-8 text-zinc-300 dark:text-zinc-600" />
              <p className="text-sm text-zinc-400 dark:text-zinc-500">
                {t("calendarPickDayHint")}
              </p>
            </div>
          )}

          <UpcomingEvents
            bcp47={bcp47}
            displayTz={displayTz}
            events={events}
            onDelete={requestDelete}
            onEdit={openEditModal}
            onDayClick={openDay}
            previewDateKey={previewDateKey}
            hoveredEventId={hoveredEventId}
            onHoverDate={setPreviewDateKey}
            onLeaveDate={() => setPreviewDateKey(null)}
          />
        </div>
      </div>

      {deletePrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onClick={() => setDeletePrompt(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("calendarDeleteSeriesTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("calendarDeleteSeriesBody")
                .replace("{title}", deletePrompt.ev.title)
                .replace("{n}", String(deletePrompt.ids.length))}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                onClick={() => {
                  const { ev, ids } = deletePrompt;
                  setDeletePrompt(null);
                  void performDelete(ev, "all", ids);
                }}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                {t("calendarDeleteSeriesAll").replace(
                  "{n}",
                  String(deletePrompt.ids.length),
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const { ev } = deletePrompt;
                  setDeletePrompt(null);
                  void performDelete(ev, "one", [ev.id]);
                }}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
              >
                {t("calendarDeleteSeriesOne")}
              </button>
            </div>
            <button
              type="button"
              onClick={() => setDeletePrompt(null)}
              className="mt-3 w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
            >
              {t("calendarCancel")}
            </button>
          </div>
        </div>
      )}

      {editScopePrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onClick={() => setEditScopePrompt(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("calendarEditScopeTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("calendarEditScopeBody")}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {(["this", "following", "all"] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => {
                    const ev = editScopePrompt;
                    setEditScopePrompt(null);
                    void performUpdate(ev, scope);
                  }}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-left text-sm font-medium text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
                >
                  {t(
                    scope === "this"
                      ? "calendarRecurrenceScopeThis"
                      : scope === "following"
                        ? "calendarRecurrenceScopeFollowing"
                        : "calendarRecurrenceScopeAll",
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setEditScopePrompt(null)}
              className="mt-3 w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
            >
              {t("calendarCancel")}
            </button>
          </div>
        </div>
      )}

      {recurringDeletePrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onClick={() => setRecurringDeletePrompt(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("calendarDeleteScopeTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("calendarDeleteScopeBody")}
            </p>
            <div className="mt-4 flex flex-col gap-2">
              {(["this", "following", "all"] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => {
                    const ev = recurringDeletePrompt;
                    void performRecurringDelete(ev, scope);
                  }}
                  className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50 dark:border-zinc-600 dark:bg-zinc-800 dark:hover:bg-red-950/30"
                >
                  {t(
                    scope === "this"
                      ? "calendarRecurrenceScopeThis"
                      : scope === "following"
                        ? "calendarRecurrenceScopeFollowing"
                        : "calendarRecurrenceScopeAll",
                  )}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setRecurringDeletePrompt(null)}
              className="mt-3 w-full text-center text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
            >
              {t("calendarCancel")}
            </button>
          </div>
        </div>
      )}

      {resetPrompt && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4"
          role="presentation"
          onClick={() => !resetBusy && setResetPrompt(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              {t("calendarResetAllTitle")}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              {t("calendarResetAllBody")}
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => void performResetAll()}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {t("calendarResetAllConfirm")}
              </button>
              <button
                type="button"
                disabled={resetBusy}
                onClick={() => setResetPrompt(false)}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200"
              >
                {t("calendarCancel")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEventModal && (
        <EventModal
          initialDate={addModalDate}
          editEvent={editingEvent}
          onSave={saveEvent}
          onUpdate={updateEvent}
          onClose={() => setShowEventModal(false)}
        />
      )}
      {showAllEvents && (
        <AllEventsModal
          displayTz={displayTz}
          events={events}
          onDelete={requestDelete}
          onEdit={openEditModal}
          onDayClick={openDay}
          onClose={() => setShowAllEvents(false)}
        />
      )}

      {quickAddDate && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4"
          onClick={() => {
            setQuickAddDate(null);
            setQuickTitle("");
          }}
          role="presentation"
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-700">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t("calendarQuickAddTitle")}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setQuickAddDate(null);
                  setQuickTitle("");
                }}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              className="space-y-3 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                void saveQuickEvent();
              }}
            >
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {new Date(quickAddDate + "T12:00:00").toLocaleDateString(
                  bcp47,
                  {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  },
                )}
              </p>
              <input
                type="text"
                placeholder={t("calendarTitlePlaceholder")}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                autoFocus
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              />
              <p className="text-[11px] text-zinc-400 dark:text-zinc-500">
                {t("calendarQuickAddFullForm")}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const d = quickAddDate;
                    setQuickAddDate(null);
                    setQuickTitle("");
                    if (d) {
                      setAddModalDate(d);
                      setEditingEvent(undefined);
                      setShowEventModal(true);
                    }
                  }}
                  className="flex-1 rounded-lg border border-zinc-300 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {t("calendarQuickAddFullForm")}
                </button>
                <button
                  type="submit"
                  disabled={!quickTitle.trim()}
                  className="flex-1 rounded-lg bg-blue-600 py-2 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-zinc-300 disabled:shadow-none dark:disabled:bg-zinc-600"
                >
                  {t("calendarQuickAddSave")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ToastContainer
        containerId="cal"
        position="top-center"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop
        closeOnClick
        pauseOnHover
        draggable
        theme="colored"
        style={{ zIndex: 99999 }}
      />
    </div>
  );
}
function UpcomingEvents({
  bcp47,
  displayTz,
  events,
  onDelete,
  onEdit,
  onDayClick,
  previewDateKey,
  hoveredEventId,
  onHoverDate,
  onLeaveDate,
}: {
  bcp47: string;
  displayTz: string;
  events: CalendarEvent[];
  onDelete: (id: string) => void;
  onEdit: (ev: CalendarEvent) => void;
  onDayClick: (date: string) => void;
  previewDateKey: string | null;
  hoveredEventId: string | null;
  onHoverDate: (dk: string) => void;
  onLeaveDate: () => void;
}) {
  const { t } = useI18n();
  const upcoming = useMemo(() => {
    const today = todayKey();
    return events
      .filter((e) => (e.endDate ?? e.date) >= today)
      .sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0
          ? d
          : (a.startTime ?? "").localeCompare(b.startTime ?? "");
      })
      .slice(0, 8);
  }, [events]);
  if (upcoming.length === 0) return null;
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <p className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold text-zinc-900 dark:border-zinc-800 dark:text-zinc-100">
        {t("calendarUpcoming")}
      </p>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {upcoming.map((ev) => {
          const highlighted =
            previewDateKey === ev.date || hoveredEventId === ev.id;
          return (
            <li
              key={ev.id}
              className={[
                "group flex items-center gap-3 px-4 py-2.5 transition-colors",
                highlighted
                  ? "bg-blue-50/90 ring-1 ring-inset ring-blue-200/60 dark:bg-blue-950/35 dark:ring-blue-800/40"
                  : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50",
              ].join(" ")}
              onMouseEnter={() => onHoverDate(ev.date)}
              onMouseLeave={onLeaveDate}
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${COLOR_CLASSES[ev.color].dot}`}
              />
              <Tooltip content={ev.title} placement="top">
                <button
                  type="button"
                  onClick={() => onDayClick(ev.date)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {ev.title}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {new Date(ev.date + "T12:00:00").toLocaleDateString(bcp47, {
                      month: "short",
                      day: "numeric",
                      weekday: "short",
                    })}
                    {ev.startTime &&
                      ` · ${formatEventClockLocal(ev.date, ev.startTime, displayTz)}`}
                  </p>
                </button>
              </Tooltip>
              <div className="flex shrink-0 items-center gap-1 opacity-70 transition group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => onEdit(ev)}
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-blue-600 dark:hover:bg-zinc-700 dark:hover:text-blue-400"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(ev.id)}
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-200 hover:text-red-600 dark:hover:bg-zinc-700 dark:hover:text-red-400"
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
}
