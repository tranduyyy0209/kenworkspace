"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, authFetch, getLastStoredUsername } from "@/lib/auth-context";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import {
  DAILY_COUNTER_BC,
  DAILY_COUNTER_STORAGE_PING,
} from "@/lib/daily-task-counter-broadcast";
import { DailyShutdownModal } from "./daily-shutdown-modal";
import { filterVisibleDailyTaskTemplates } from "@/lib/daily-task-groups";
import { effectiveCounterTargetCount } from "@/lib/daily-task-counter-tasks";
import {
  clearDailyTemplatesCache,
  markTemplatesMigrated,
  readDailyBootstrapCache,
  readDailyTemplatesCache,
  wasTemplatesMigrated,
  writeDailyBootstrapCache,
  writeDailyTemplatesCache,
} from "@/lib/daily-task-templates-cache";

export type TaskTemplate = {
  id: string;
  label: string;
  href: string;
  sortOrder: number;
  targetCount: number | null;
  isDefault: boolean;
  /** User-made folder for custom tasks (null = ungrouped). */
  groupName?: string | null;
};

type DailyTask = { taskKey: string; completedAt: string | null };

type StreakStatus = {
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string | null;
  missCountThisWeek: number;
  minRequiredTasks: number;
  status: "active" | "at_risk" | "broken" | "never_started";
  yesterdayMissed: boolean;
  needsSkipRecoveryPrompt: boolean;
  yesterdayCompletion: {
    completedTasks: number;
    totalTasks: number;
    complete: boolean;
  };
  today: string;
};

const EMPTY_STREAK: StreakStatus = {
  currentStreak: 0,
  longestStreak: 0,
  lastActiveDate: null,
  missCountThisWeek: 0,
  minRequiredTasks: 5,
  status: "never_started",
  yesterdayMissed: false,
  needsSkipRecoveryPrompt: false,
  yesterdayCompletion: { completedTasks: 0, totalTasks: 5, complete: false },
  today: dailyTaskLocalDate(),
};

type DailyTasksState = {
  templates: TaskTemplate[];
  tasks: DailyTask[];
  streak: number;
  streakStatus: StreakStatus;
  loading: boolean;
  counters: Record<string, number>;
  markTask: (key: string, autoDetected?: boolean) => Promise<void>;
  unmarkTask: (key: string) => Promise<void>;
  refresh: () => Promise<void>;
  patchCounters: (counters: Record<string, number>) => void;
  dismissRecoveryPrompt: (action: "skip" | "make_up" | "dont_ask_again") => Promise<void>;
  // CRUD
  updateTemplate: (id: string, patch: { label?: string; targetCount?: number | null; sortOrder?: number; href?: string; groupName?: string | null }) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  addManualTemplate: (label: string, targetCount?: number | null, href?: string | null, groupName?: string | null) => Promise<void>;
  /** Custom tasks with a target: set today's progress (e.g. 2/3). Counter key = task id. */
  setManualCounter: (taskId: string, value: number) => Promise<void>;
  reorderTemplates: (orderedIds: string[]) => Promise<void>;
  resetTemplates: () => Promise<void>;
};

const Ctx = createContext<DailyTasksState>({
  templates: [],
  tasks: [],
  streak: 0,
  streakStatus: EMPTY_STREAK,
  loading: true,
  counters: {},
  markTask: async () => {},
  unmarkTask: async () => {},
  refresh: async () => {},
  patchCounters: () => {},
  dismissRecoveryPrompt: async () => {},
  updateTemplate: async () => {},
  deleteTemplate: async () => {},
  addManualTemplate: async () => {},
  setManualCounter: async () => {},
  reorderTemplates: async () => {},
  resetTemplates: async () => {},
});

export function useDailyTasks() {
  return useContext(Ctx);
}

function localDate(): string {
  return dailyTaskLocalDate();
}

const COUNTERS_MIN_INTERVAL_MS = 30_000;
const COUNTERS_DEBOUNCE_MS = 2_000;
const IDLE_RESYNC_MS = 10 * 60_000;
const DATE_CHECK_MS = 60_000;

/** `enabled` false: nothing is loaded yet (signed out, or the login is still being read). */
export function DailyTasksProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  // Stored username until /api/auth/me answers: keeps the first bootstrap (sent
  // with the stored token anyway) from being thrown away and fetched again.
  const [storedUsername] = useState(() => getLastStoredUsername());
  const userId = user?.username ?? (authLoading ? storedUsername : null) ?? "__guest__";
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [streakStatus, setStreakStatus] = useState<StreakStatus>(EMPTY_STREAK);
  const [loading, setLoading] = useState(true);
  const [counters, setCounters] = useState<Record<string, number>>({});
  const dateRef = useRef(localDate());
  const templatesRef = useRef<TaskTemplate[]>([]);
  const countersInFlightRef = useRef<Promise<void> | null>(null);
  const countersDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCountersFetchRef = useRef(0);
  const bootstrapUserRef = useRef<string | null>(null);

  const applyBootstrap = useCallback((data: {
    templates?: TaskTemplate[];
    tasks?: DailyTask[];
    streak?: unknown;
    counters?: Record<string, number>;
    date?: string;
  }) => {
    if (data.templates) {
      const filtered = filterVisibleDailyTaskTemplates(data.templates);
      setTemplates(filtered);
      templatesRef.current = filtered;
      writeDailyTemplatesCache(userId, filtered);
    }
    if (data.tasks) setTasks(data.tasks);
    if (data.streak && typeof data.streak === "object") {
      setStreakStatus(data.streak as StreakStatus);
    } else if (typeof data.streak === "number") {
      setStreakStatus({ ...EMPTY_STREAK, currentStreak: data.streak });
    }
    if (data.counters) setCounters(data.counters);
    if (data.date) dateRef.current = data.date;
    setLoading(false);
  }, [userId]);

  const fetchBootstrap = useCallback(async () => {
    if (typeof window === "undefined") return;
    try {
      const date = localDate();
      const res = await ieltsGuestFetch(`/api/daily-tasks/bootstrap?date=${date}`);
      if (!res.ok) return;
      const data = await res.json();
      applyBootstrap(data);
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [applyBootstrap]);

  const maybeMigrateTemplates = useCallback(async () => {
    if (wasTemplatesMigrated(userId)) return;
    try {
      const res = await ieltsGuestFetch("/api/daily-tasks/templates/migrate", {
        method: "POST",
      });
      if (!res.ok) return;
      markTemplatesMigrated(userId);
      const data = await res.json();
      const migrated = Array.isArray(data) ? data : data?.templates;
      if (Array.isArray(migrated)) {
        applyBootstrap({ templates: migrated as TaskTemplate[] });
      }
    } catch { /* ignore */ }
  }, [applyBootstrap, userId]);

  // Fast read — no server-side reconciliation.
  const fetchCountersCore = useCallback(async () => {
    if (typeof window === "undefined") { setCounters({}); return; }
    const now = Date.now();
    if (
      countersInFlightRef.current &&
      now - lastCountersFetchRef.current < COUNTERS_MIN_INTERVAL_MS
    ) {
      return countersInFlightRef.current;
    }
    lastCountersFetchRef.current = now;

    const run = (async () => {
      try {
        const date = localDate();
        const res = await ieltsGuestFetch(`/api/daily-tasks/counters?date=${date}`);
        if (res.ok) {
          const data = await res.json() as { counters: Record<string, number> };
          setCounters(data.counters ?? {});
        }
      } catch { /* ignore */ }
    })();

    countersInFlightRef.current = run;
    try {
      await run;
    } finally {
      if (countersInFlightRef.current === run) {
        countersInFlightRef.current = null;
      }
    }
  }, []);

  const fetchCounters = useCallback((opts?: { immediate?: boolean }) => {
    if (countersDebounceRef.current) {
      clearTimeout(countersDebounceRef.current);
      countersDebounceRef.current = null;
    }
    const delay = opts?.immediate ? 0 : COUNTERS_DEBOUNCE_MS;
    countersDebounceRef.current = setTimeout(() => {
      countersDebounceRef.current = null;
      void fetchCountersCore();
    }, delay);
  }, [fetchCountersCore]);

  const hiddenSinceRef = useRef<number | null>(null);

  // Load via single bootstrap request (+ background template migrate once).
  useEffect(() => {
    if (!enabled) return;
    if (bootstrapUserRef.current === userId) return;
    bootstrapUserRef.current = userId;

    // Paint the last snapshot at once (no spinner); the network result replaces it.
    const snap = readDailyBootstrapCache(userId);
    if (snap) {
      const sameDay = snap.date === localDate();
      const tpl = filterVisibleDailyTaskTemplates(snap.templates);
      setTemplates(tpl);
      templatesRef.current = tpl;
      setTasks(
        sameDay ? snap.tasks : tpl.map((t) => ({ taskKey: t.id, completedAt: null })),
      );
      if (sameDay) {
        setCounters(snap.counters ?? {});
        if (snap.streak && typeof snap.streak === "object") setStreakStatus(snap.streak as StreakStatus);
      }
      setLoading(false);
    } else {
      const cached = readDailyTemplatesCache(userId);
      if (cached?.length) {
        setTemplates(cached);
        templatesRef.current = cached;
        setLoading(false);
      }
    }

    void (async () => {
      await fetchBootstrap();
      void maybeMigrateTemplates();
    })();
  }, [enabled, userId, fetchBootstrap, maybeMigrateTemplates]);

  // Keep the snapshot current (bootstrap results and local ticks alike).
  useEffect(() => {
    if (loading || !templates.length) return;
    writeDailyBootstrapCache({
      userId,
      date: dateRef.current,
      templates,
      tasks,
      counters,
      streak: streakStatus,
    });
  }, [loading, userId, templates, tasks, counters, streakStatus]);

  const softResync = useCallback(async () => {
    await fetchBootstrap();
  }, [fetchBootstrap]);

  // Midnight rollover + idle resync only — no counter polling.
  useEffect(() => {
    if (!enabled) return;
    const onDateChange = () => {
      const date = localDate();
      if (date === dateRef.current) return;
      dateRef.current = date;
      void fetchBootstrap();
    };

    const checkDate = () => {
      if (document.visibilityState === "hidden") return;
      onDateChange();
    };

    const id = setInterval(checkDate, DATE_CHECK_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenSinceRef.current = Date.now();
        return;
      }
      const hiddenSince = hiddenSinceRef.current;
      hiddenSinceRef.current = null;
      onDateChange();
      if (
        hiddenSince != null &&
        Date.now() - hiddenSince >= IDLE_RESYNC_MS
      ) {
        void softResync();
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled, fetchBootstrap, softResync]);

  // Auto-detection events
  useEffect(() => {
    const handler = (e: Event) => {
      const { taskKey, completedAt } = (e as CustomEvent).detail ?? {};
      if (!taskKey) return;
      const at = completedAt ?? new Date().toISOString();
      setTasks((prev) => {
        const has = prev.some((t) => t.taskKey === taskKey);
        if (!has) return [...prev, { taskKey, completedAt: at }];
        return prev.map((t) =>
          t.taskKey === taskKey && !t.completedAt ? { ...t, completedAt: at } : t,
        );
      });
    };
    window.addEventListener("daily-task-auto-detected", handler);
    return () => window.removeEventListener("daily-task-auto-detected", handler);
  }, []);

  useEffect(() => {
    const applyCounter = (counterKey: string, value: number) => {
      setCounters((prev) => ({ ...prev, [counterKey]: value }));
    };

    const handler = (e: Event) => {
      const { counterKey, value } = (e as CustomEvent).detail ?? {};
      if (typeof counterKey !== "string" || typeof value !== "number") return;
      applyCounter(counterKey, value);
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === DAILY_COUNTER_STORAGE_PING) {
        fetchCounters();
      }
    };

    window.addEventListener("daily-counter-updated", handler);
    window.addEventListener("storage", onStorage);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(DAILY_COUNTER_BC);
      bc.onmessage = (ev: MessageEvent) => {
        const { counterKey, value, completed, taskKey } = (ev.data ?? {}) as {
          counterKey?: string;
          value?: number;
          completed?: boolean;
          taskKey?: string;
        };
        if (typeof counterKey === "string" && typeof value === "number") {
          applyCounter(counterKey, value);
        }
        if (!taskKey || typeof value !== "number") return;
        const tmpl = templatesRef.current.find((t) => t.id === taskKey);
        const target = tmpl ? effectiveCounterTargetCount(tmpl.id, tmpl.targetCount) : null;
        if (target != null && target > 0) {
          if (value >= target) {
            const now = new Date().toISOString();
            setTasks((prev) =>
              prev.map((t) =>
                t.taskKey === taskKey && !t.completedAt
                  ? { ...t, completedAt: now }
                  : t,
              ),
            );
          } else {
            setTasks((prev) =>
              prev.map((t) =>
                t.taskKey === taskKey ? { ...t, completedAt: null } : t,
              ),
            );
          }
          return;
        }
        if (completed) {
          const now = new Date().toISOString();
          setTasks((prev) =>
            prev.map((t) =>
              t.taskKey === taskKey && !t.completedAt
                ? { ...t, completedAt: now }
                : t,
            ),
          );
        }
      };
    } catch {
      /* BroadcastChannel unsupported */
    }

    return () => {
      window.removeEventListener("daily-counter-updated", handler);
      window.removeEventListener("storage", onStorage);
      bc?.close();
    };
  }, [fetchCounters]);

  const applyStreakResponse = useCallback((d: { streak?: unknown }) => {
    if (d.streak && typeof d.streak === "object") {
      setStreakStatus(d.streak as StreakStatus);
    } else if (typeof d.streak === "number") {
      setStreakStatus((prev) => ({ ...prev, currentStreak: d.streak as number }));
    }
  }, []);

  const markTask = useCallback(async (key: string, autoDetected = false) => {
    const now = new Date().toISOString();
    setTasks((prev) => {
      const has = prev.some((t) => t.taskKey === key);
      return has
        ? prev.map((t) => (t.taskKey === key ? { ...t, completedAt: now } : t))
        : [...prev, { taskKey: key, completedAt: now }];
    });
    try {
      const res = await ieltsGuestFetch("/api/daily-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskKey: key, completed: true, autoDetected, date: dateRef.current }),
      });
      if (res.ok) applyStreakResponse(await res.json());
    } catch { /* ignore */ }
  }, [applyStreakResponse]);

  const unmarkTask = useCallback(async (key: string) => {
    setTasks((prev) => {
      const has = prev.some((t) => t.taskKey === key);
      return has
        ? prev.map((t) => (t.taskKey === key ? { ...t, completedAt: null } : t))
        : [...prev, { taskKey: key, completedAt: null }];
    });
    try {
      const res = await ieltsGuestFetch("/api/daily-tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskKey: key, completed: false, date: dateRef.current }),
      });
      if (res.ok) applyStreakResponse(await res.json());
    } catch { /* ignore */ }
  }, [applyStreakResponse]);

  const setManualCounter = useCallback(
    async (taskId: string, value: number) => {
      const tmpl = templatesRef.current.find((t) => t.id === taskId);
      const target = tmpl?.targetCount ?? null;
      if (!tmpl || !target || !taskId.startsWith("manual_")) return;
      const v = Math.max(0, Math.floor(value));
      const wasDone = (counters[taskId] ?? 0) >= target;
      const nowDone = v >= target;
      setCounters((prev) => ({ ...prev, [taskId]: v }));
      if (wasDone !== nowDone) {
        const at = nowDone ? new Date().toISOString() : null;
        setTasks((prev) =>
          prev.some((t) => t.taskKey === taskId)
            ? prev.map((t) => (t.taskKey === taskId ? { ...t, completedAt: at } : t))
            : [...prev, { taskKey: taskId, completedAt: at }],
        );
      }
      try {
        await ieltsGuestFetch("/api/daily-tasks/counters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            counterKey: taskId,
            taskKey: taskId,
            mode: "set",
            value: v,
            threshold: target,
            date: dateRef.current,
          }),
        });
        // Completion flipped → streak/day status may change.
        if (wasDone !== nowDone) await fetchBootstrap();
      } catch { /* ignore */ }
    },
    [counters, fetchBootstrap],
  );

  const dismissRecoveryPrompt = useCallback(
    async (action: "skip" | "make_up" | "dont_ask_again") => {
      setStreakStatus((prev) => ({ ...prev, needsSkipRecoveryPrompt: false }));
      try {
        const res = await authFetch("/api/streak/skip-recovery/dismiss", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        if (res.ok) applyStreakResponse(await res.json());
      } catch { /* ignore */ }
    },
    [applyStreakResponse],
  );

  // ── CRUD ────────────────────────────────────────────────────────────────

  const updateTemplate = useCallback(
    async (id: string, patch: { label?: string; targetCount?: number | null; sortOrder?: number; href?: string; groupName?: string | null }) => {
      // Optimistic
      setTemplates((prev) => {
        const next = prev.map((t) => {
          if (t.id !== id) return t;
          return {
            ...t,
            ...(patch.label !== undefined ? { label: patch.label } : {}),
            ...("targetCount" in patch ? { targetCount: patch.targetCount ?? null } : {}),
            ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
            ...(patch.href !== undefined ? { href: patch.href } : {}),
            ...("groupName" in patch ? { groupName: patch.groupName?.trim() || null } : {}),
          };
        });
        templatesRef.current = next;
        return next;
      });
      try {
        await ieltsGuestFetch(`/api/daily-tasks/templates/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...patch, clientDate: dateRef.current }),
        });
        // If targetCount changed, server may have re-ticked or un-ticked today's
        // task — re-fetch so the sidebar reflects the new completion state.
        if ("targetCount" in patch) {
          clearDailyTemplatesCache();
          await fetchBootstrap();
        }
      } catch { /* ignore */ }
    },
    [fetchBootstrap],
  );

  const deleteTemplate = useCallback(async (id: string) => {
    setTemplates((prev) => {
      const next = prev.filter((t) => t.id !== id);
      templatesRef.current = next;
      return next;
    });
    setTasks((prev) => prev.filter((t) => t.taskKey !== id));
    clearDailyTemplatesCache();
    try {
      await ieltsGuestFetch(`/api/daily-tasks/templates/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      // Refresh streak — total tasks just dropped, may flip status.
      await fetchBootstrap();
    } catch { /* ignore */ }
  }, [fetchBootstrap]);

  const addManualTemplate = useCallback(
    async (
      label: string,
      targetCount: number | null = null,
      href: string | null = null,
      groupName: string | null = null,
    ) => {
      try {
        const res = await ieltsGuestFetch("/api/daily-tasks/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label,
            targetCount,
            ...(href?.trim() ? { href: href.trim() } : {}),
            ...(groupName?.trim() ? { groupName: groupName.trim() } : {}),
          }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => null)) as { error?: string } | null;
          if (err?.error) console.error("add daily task:", err.error);
          return;
        }
        const created = (await res.json()) as TaskTemplate;
        setTemplates((prev) => {
          const next = [...prev, created];
          templatesRef.current = next;
          return next;
        });
        clearDailyTemplatesCache();
        writeDailyTemplatesCache(userId, templatesRef.current);
        // Add the empty completion row so optimistic ticks find it.
        setTasks((prev) => [...prev, { taskKey: created.id, completedAt: null }]);
        await fetchBootstrap();
      } catch { /* ignore */ }
    },
    [fetchBootstrap, userId],
  );

  const reorderTemplates = useCallback(async (orderedIds: string[]) => {
    // Optimistic local reorder
    let reordered: TaskTemplate[] = [];
    setTemplates((prev) => {
      const map = new Map(prev.map((t) => [t.id, t]));
      reordered = orderedIds
        .map((id, i) => {
          const t = map.get(id);
          return t ? { ...t, sortOrder: i } : null;
        })
        .filter((t): t is TaskTemplate => t !== null);
      // Append any templates not in orderedIds (defensive — shouldn't happen)
      for (const t of prev) {
        if (!orderedIds.includes(t.id)) reordered.push({ ...t, sortOrder: reordered.length });
      }
      templatesRef.current = reordered;
      return reordered;
    });
    // Persist each affected row's sort_order. Fire in parallel; don't block UI.
    try {
      await Promise.all(
        reordered.map((t) =>
          ieltsGuestFetch(`/api/daily-tasks/templates/${encodeURIComponent(t.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sortOrder: t.sortOrder }),
          }),
        ),
      );
    } catch { /* ignore */ }
  }, []);

  const resetTemplates = useCallback(async () => {
    try {
      const res = await ieltsGuestFetch("/api/daily-tasks/templates/reset", {
        method: "POST",
      });
      if (!res.ok) return;
      clearDailyTemplatesCache();
      await fetchBootstrap();
    } catch { /* ignore */ }
  }, [fetchBootstrap]);

  const patchCounters = useCallback((next: Record<string, number>) => {
    setCounters(next);
  }, []);

  const value = useMemo(() => ({
    templates,
    tasks,
    streak: streakStatus.currentStreak,
    streakStatus,
    loading,
    counters,
    markTask,
    unmarkTask,
    refresh: fetchBootstrap,
    patchCounters,
    dismissRecoveryPrompt,
    updateTemplate,
    deleteTemplate,
    addManualTemplate,
    setManualCounter,
    reorderTemplates,
    resetTemplates,
  }), [
    templates, tasks, streakStatus, loading, counters,
    markTask, unmarkTask, fetchBootstrap, patchCounters,
    dismissRecoveryPrompt,
    updateTemplate, deleteTemplate, addManualTemplate, setManualCounter, reorderTemplates, resetTemplates,
  ]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {enabled ? <DailyShutdownModal /> : null}
    </Ctx.Provider>
  );
}
