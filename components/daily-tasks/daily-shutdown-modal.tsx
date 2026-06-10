"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Moon, X, CheckCircle2, Circle } from "lucide-react";
import { useDailyTasks, type TaskTemplate } from "./daily-tasks-context";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/components/i18n-provider";
import { getDailyDayProgress } from "@/lib/daily-day-progress";
import {
  getMidnightUrgency,
  type MidnightUrgency,
} from "@/lib/daily-midnight-urgency";
import {
  getShutdownNudgeMode,
  isShutdownRemindersDisabled,
  markEveningShutdownAutoShown,
  markShutdownNudged,
  setShutdownRemindersDisabled,
  setShutdownSnooze,
  shouldAutoShowShutdown,
  SHUTDOWN_SNOOZE_MS,
} from "@/lib/daily-shutdown-nudge";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { taskHasNavLink } from "@/lib/daily-task-href";
import { effectiveCounterTargetCount } from "@/lib/daily-task-counter-tasks";
import {
  YOUTUBE_LEARN_TASK_ID,
  YOUTUBE_VOCAB_COUNTER_KEY,
  YOUTUBE_WATCH_COUNTER_KEY,
  YOUTUBE_WATCH_TARGET_SECONDS,
} from "@/lib/daily-youtube-learn";
import {
  CHESS_TASK_SET,
  filterVisibleDailyTaskTemplates,
  isChessTaskActiveToday,
} from "@/lib/daily-task-groups";
import { DailyTaskNavLink } from "./daily-task-nav-link";
import { COUNTER_TASKS } from "./daily-tasks-auto-detect";

const DISMISS_KEY_PREFIX = "kfc_shutdown_dismiss_";
const COMPLETED_KEY_PREFIX = "kfc_shutdown_done_";

function localDateKey(): string {
  return dailyTaskLocalDate();
}

function isTemplateDone(
  tmpl: TaskTemplate,
  tasks: { taskKey: string; completedAt: string | null }[],
  counters: Record<string, number>,
): boolean {
  const counterCfg = COUNTER_TASKS[tmpl.id];
  const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount);
  if (counterCfg && target != null) {
    const raw = counters[counterCfg.counterKey] ?? 0;
    if (tmpl.id === YOUTUBE_LEARN_TASK_ID) {
      const watchSec = counters[YOUTUBE_WATCH_COUNTER_KEY] ?? 0;
      return raw >= target && watchSec >= YOUTUBE_WATCH_TARGET_SECONDS;
    }
    return raw >= target;
  }
  return Boolean(tasks.find((t) => t.taskKey === tmpl.id)?.completedAt);
}

function incompleteTemplates(
  templates: TaskTemplate[],
  tasks: { taskKey: string; completedAt: string | null }[],
  counters: Record<string, number>,
): TaskTemplate[] {
  return [...templates]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .filter((t) => !isTemplateDone(t, tasks, counters));
}

export function DailyShutdownModal() {
  const { user } = useAuth();
  const { locale } = useI18n();
  const isVi = locale === "vi";
  const { templates, tasks, streakStatus, loading, counters } = useDailyTasks();
  const [open, setOpen] = useState(false);
  const [urgency, setUrgency] = useState<MidnightUrgency>(() => getMidnightUrgency());

  const dateKey = localDateKey();
  const activeTemplates = useMemo(
    () =>
      filterVisibleDailyTaskTemplates([...templates])
        .filter(
          (t) => !CHESS_TASK_SET.has(t.id) || isChessTaskActiveToday(t.id),
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [templates],
  );
  const doneCount = useMemo(
    () =>
      activeTemplates.filter((tmpl) => isTemplateDone(tmpl, tasks, counters))
        .length,
    [activeTemplates, tasks, counters],
  );
  const total = activeTemplates.length;
  const minRequired = Math.min(
    streakStatus.minRequiredTasks || total || 1,
    total || 1,
  );
  const day = useMemo(
    () => getDailyDayProgress(doneCount, total, minRequired),
    [doneCount, total, minRequired],
  );
  const pending = useMemo(
    () => incompleteTemplates(activeTemplates, tasks, counters),
    [activeTemplates, tasks, counters],
  );

  const nudgeMode = getShutdownNudgeMode();
  const isEveningNudge = nudgeMode === "evening";

  const tryAutoOpen = useCallback(() => {
    if (!user || loading || total === 0 || day.dayComplete) return;
    if (typeof window === "undefined") return;
    if (document.visibilityState === "hidden") return;
    const remindersDisabled = isShutdownRemindersDisabled(user.id);
    const dismissedTonight = Boolean(
      localStorage.getItem(`${DISMISS_KEY_PREFIX}${dateKey}`),
    );
    const completedToday = Boolean(
      localStorage.getItem(`${COMPLETED_KEY_PREFIX}${dateKey}`),
    );
    if (
      !shouldAutoShowShutdown({
        dismissedTonight,
        completedToday,
        dayComplete: day.dayComplete,
        remindersDisabled,
      })
    ) {
      return;
    }
    if (getShutdownNudgeMode() === "evening") {
      markEveningShutdownAutoShown(dateKey);
    } else {
      markShutdownNudged(dateKey);
    }
    setOpen(true);
  }, [user, loading, total, day.dayComplete, dateKey]);

  useEffect(() => {
    tryAutoOpen();
    const id = setInterval(tryAutoOpen, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") tryAutoOpen();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [tryAutoOpen]);

  useEffect(() => {
    const tick = () => setUrgency(getMidnightUrgency());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("daily-shutdown-open", onOpen);
    return () => window.removeEventListener("daily-shutdown-open", onOpen);
  }, []);

  const dismissTonight = () => {
    localStorage.setItem(`${DISMISS_KEY_PREFIX}${dateKey}`, "1");
    setOpen(false);
  };

  const snoozeLater = () => {
    setShutdownSnooze(Date.now() + SHUTDOWN_SNOOZE_MS);
    setOpen(false);
  };

  const dismissForever = () => {
    if (user) setShutdownRemindersDisabled(user.id);
    setOpen(false);
  };

  const endDay = () => {
    if (!day.dayComplete) return;
    localStorage.setItem(`${COMPLETED_KEY_PREFIX}${dateKey}`, "1");
    setOpen(false);
  };

  if (!user || !open) return null;

  const urgencyLine = isVi ? urgency.countdownVi : urgency.countdownEn;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-end justify-center p-4 sm:items-center"
      role="dialog"
      aria-modal
      aria-labelledby="daily-shutdown-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-zinc-900/50 backdrop-blur-[2px]"
        aria-label={isVi ? "Đóng" : "Close"}
        onClick={() => setOpen(false)}
      />
      <div className="relative w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="absolute right-3 top-3 rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-4 flex items-center gap-3 pr-8">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            <Moon className="h-5 w-5" />
          </span>
          <div>
            <h2
              id="daily-shutdown-title"
              className="text-lg font-semibold text-zinc-900 dark:text-zinc-100"
            >
              {isEveningNudge
                ? isVi
                  ? "Kết thúc ngày"
                  : "End your day"
                : isVi
                  ? "Check-in hôm nay"
                  : "Daily check-in"}
            </h2>
            <p className="text-[12px] text-zinc-500 dark:text-zinc-400">
              {isEveningNudge
                ? isVi
                  ? "Trước khi ngủ — hoàn thành tối thiểu"
                  : "Before sleep — hit your minimum"
                : isVi
                  ? "Còn task chưa tick — làm nhanh vài cái"
                  : "Tasks still open — knock out a few"}
            </p>
          </div>
        </div>

        <div
          className={`mb-4 rounded-xl px-3 py-2 text-center text-sm font-semibold tabular-nums ${
            urgency.level === "critical"
              ? "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
              : urgency.level === "warning"
                ? "bg-amber-100 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100"
                : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
          }`}
        >
          {urgencyLine}
        </div>

        <div className="mb-3 flex items-baseline justify-between gap-2">
          <span
            className={`text-sm font-bold ${
              day.dayComplete
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {day.dayComplete
              ? isVi
                ? "Ngày hoàn tất"
                : "Day complete"
              : isVi
                ? "Ngày chưa xong"
                : "Day incomplete"}
          </span>
          <span className="text-sm font-bold tabular-nums text-zinc-700 dark:text-zinc-300">
            {day.progressPct}% {isVi ? "xong" : "done"}
          </span>
        </div>

        <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              day.dayComplete ? "bg-emerald-500" : "bg-rose-500"
            }`}
            style={{ width: `${day.progressPct}%` }}
          />
        </div>

        <p className="mb-3 text-[12px] text-zinc-500 dark:text-zinc-400">
          {isVi
            ? `Cần ${day.minRequired} task để giữ chuỗi · ${doneCount}/${total} đã xong`
            : `Need ${day.minRequired} tasks for streak · ${doneCount}/${total} done`}
        </p>

        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
          {isEveningNudge
            ? isVi
              ? "Trước khi ngủ"
              : "Before ending today"
            : isVi
              ? "Còn lại hôm nay"
              : "Still on your list"}
        </p>
        <ul className="mb-4 max-h-48 space-y-1.5 overflow-y-auto">
          {pending.length === 0 ? (
            <li className="text-sm text-emerald-600 dark:text-emerald-400">
              {isVi ? "Đủ điều kiện kết thúc ngày." : "Ready to end the day."}
            </li>
          ) : (
            pending.map((tmpl) => {
              const hasLink = taskHasNavLink(tmpl.href);
              const inner = (
                <>
                  <Circle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span className="min-w-0 flex-1 truncate">{tmpl.label}</span>
                </>
              );
              return (
                <li key={tmpl.id}>
                  {hasLink ? (
                    <DailyTaskNavLink
                      href={tmpl.href}
                      onClick={() => setOpen(false)}
                      className="flex items-center gap-2 rounded-lg border border-rose-200/80 bg-rose-50/50 px-3 py-2 text-sm font-medium text-rose-900 hover:bg-rose-100 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-100 dark:hover:bg-rose-950/50"
                    >
                      {inner}
                    </DailyTaskNavLink>
                  ) : (
                    <div className="flex items-center gap-2 rounded-lg border border-rose-200/80 bg-rose-50/50 px-3 py-2 text-sm font-medium text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-100">
                      {inner}
                    </div>
                  )}
                </li>
              );
            })
          )}
        </ul>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={!day.dayComplete}
            onClick={endDay}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            <CheckCircle2 className="h-4 w-4" />
            {isVi ? "Kết thúc ngày" : "End day"}
          </button>
          {isEveningNudge ? (
            <button
              type="button"
              onClick={dismissTonight}
              className="text-center text-[12px] text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
            >
              {isVi ? "Không phải tối nay" : "Not tonight"}
            </button>
          ) : (
            <button
              type="button"
              onClick={snoozeLater}
              className="text-center text-[12px] text-zinc-500 underline-offset-2 hover:underline dark:text-zinc-400"
            >
              {isVi ? "Nhắc lại sau 2 giờ" : "Remind me in 2 hours"}
            </button>
          )}
          <button
            type="button"
            onClick={dismissForever}
            className="text-center text-[11px] text-zinc-400 underline-offset-2 hover:text-zinc-600 hover:underline dark:text-zinc-500 dark:hover:text-zinc-300"
          >
            {isVi ? "Không nhắc lại nữa" : "Don't remind me again"}
          </button>
        </div>
      </div>
    </div>
  );
}
