"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useAuth, authFetch } from "@/lib/auth-context";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import {
  DAILY_COUNTER_BC,
  DAILY_COUNTER_STORAGE_PING,
} from "@/lib/daily-task-counter-broadcast";
import { DailyShutdownModal } from "./daily-shutdown-modal";
import { filterVisibleDailyTaskTemplates } from "@/lib/daily-task-groups";

export type TaskTemplate = {
  id: string;
  label: string;
  href: string;
  sortOrder: number;
  targetCount: number | null;
  isDefault: boolean;
};

export type DailyTask = { taskKey: string; completedAt: string | null };

export type StreakStatus = {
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
  dismissRecoveryPrompt: (action: "skip" | "make_up" | "dont_ask_again") => Promise<void>;
  // CRUD
  updateTemplate: (id: string, patch: { label?: string; targetCount?: number | null; sortOrder?: number; href?: string }) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  addManualTemplate: (label: string, targetCount?: number | null, href?: string | null) => Promise<void>;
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
  dismissRecoveryPrompt: async () => {},
  updateTemplate: async () => {},
  deleteTemplate: async () => {},
  addManualTemplate: async () => {},
  reorderTemplates: async () => {},
  resetTemplates: async () => {},
});

export function useDailyTasks() {
  return useContext(Ctx);
}

function localDate(): string {
  return dailyTaskLocalDate();
}

export function DailyTasksProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [streakStatus, setStreakStatus] = useState<StreakStatus>(EMPTY_STREAK);
  const [loading, setLoading] = useState(true);
  const [counters, setCounters] = useState<Record<string, number>>({});
  const dateRef = useRef(localDate());
  const templatesRef = useRef<TaskTemplate[]>([]);

  // Fetch templates from API
  const fetchTemplates = useCallback(async () => {
    if (typeof window === "undefined") { setTemplates([]); templatesRef.current = []; return []; }
    try {
      const res = await ieltsGuestFetch("/api/daily-tasks/templates");
      if (res.ok) {
        const data = filterVisibleDailyTaskTemplates(
          (await res.json()) as TaskTemplate[],
        );
        setTemplates(data);
        templatesRef.current = data;
        return data;
      }
    } catch { /* ignore */ }
    return [];
  }, []);

  // Fetch today's completions + full streak status
  const fetchTasks = useCallback(async (tmpls?: TaskTemplate[]) => {
    const t = tmpls ?? templatesRef.current;
    if (typeof window === "undefined" || t.length === 0) { setTasks([]); setStreakStatus(EMPTY_STREAK); setLoading(false); return; }
    try {
      const date = localDate();
      dateRef.current = date;
      const keys = t.map((x) => x.id).join(",");
      const res = await ieltsGuestFetch(`/api/daily-tasks?date=${date}&keys=${encodeURIComponent(keys)}`);
      if (res.ok) {
        const data = await res.json();
        setTasks(data.tasks);
        if (data.streak && typeof data.streak === "object") {
          setStreakStatus(data.streak as StreakStatus);
        } else if (typeof data.streak === "number") {
          setStreakStatus({ ...EMPTY_STREAK, currentStreak: data.streak });
        }
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  // Fetch today's counters (server-backed, cross-device)
  const fetchCounters = useCallback(async () => {
    if (typeof window === "undefined") { setCounters({}); return; }
    try {
      const date = localDate();
      const res = await ieltsGuestFetch(`/api/daily-tasks/counters?date=${date}`);
      if (res.ok) {
        const data = await res.json() as { counters: Record<string, number> };
        setCounters(data.counters ?? {});
        // Server may uncomplete counter tasks (e.g. IELTS writing below 150 words).
        await fetchTasks();
      }
    } catch { /* ignore */ }
  }, [fetchTasks]);

  // Load on mount
  useEffect(() => {
    if (typeof window === "undefined") { setLoading(false); return; }
    (async () => {
      const tmpls = await fetchTemplates();
      await Promise.all([fetchTasks(tmpls), fetchCounters()]);
    })();
  }, [user, fetchTemplates, fetchTasks, fetchCounters]);

  // Midnight reset + refetch counters when returning to tab (cross-device sync).
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (localDate() !== dateRef.current) {
        dateRef.current = localDate();
        void fetchTasks();
      }
      void fetchCounters();
    };

    const check = () => {
      if (localDate() !== dateRef.current) {
        dateRef.current = localDate();
        fetchTasks();
        fetchCounters();
      }
    };
    const id = setInterval(check, 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [fetchTasks, fetchCounters]);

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
      if (e.key === DAILY_COUNTER_STORAGE_PING) void fetchCounters();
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
        const target = tmpl?.targetCount;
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
    async (id: string, patch: { label?: string; targetCount?: number | null; sortOrder?: number; href?: string }) => {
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
          await fetchTasks(templatesRef.current);
        }
      } catch { /* ignore */ }
    },
    [fetchTasks],
  );

  const deleteTemplate = useCallback(async (id: string) => {
    setTemplates((prev) => {
      const next = prev.filter((t) => t.id !== id);
      templatesRef.current = next;
      return next;
    });
    setTasks((prev) => prev.filter((t) => t.taskKey !== id));
    try {
      await ieltsGuestFetch(`/api/daily-tasks/templates/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      // Refresh streak — total tasks just dropped, may flip status.
      await fetchTasks(templatesRef.current);
    } catch { /* ignore */ }
  }, [fetchTasks]);

  const addManualTemplate = useCallback(
    async (label: string, targetCount: number | null = null, href: string | null = null) => {
      try {
        const res = await ieltsGuestFetch("/api/daily-tasks/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label,
            targetCount,
            ...(href?.trim() ? { href: href.trim() } : {}),
          }),
        });
        if (!res.ok) return;
        const created = (await res.json()) as TaskTemplate;
        setTemplates((prev) => {
          const next = [...prev, created];
          templatesRef.current = next;
          return next;
        });
        // Add the empty completion row so optimistic ticks find it.
        setTasks((prev) => [...prev, { taskKey: created.id, completedAt: null }]);
        await fetchTasks(templatesRef.current);
      } catch { /* ignore */ }
    },
    [fetchTasks],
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
      const tmpls = await fetchTemplates();
      await fetchTasks(tmpls);
    } catch { /* ignore */ }
  }, [fetchTemplates, fetchTasks]);

  const value = useMemo(() => ({
    templates,
    tasks,
    streak: streakStatus.currentStreak,
    streakStatus,
    loading,
    counters,
    markTask,
    unmarkTask,
    refresh: fetchTasks,
    dismissRecoveryPrompt,
    updateTemplate,
    deleteTemplate,
    addManualTemplate,
    reorderTemplates,
    resetTemplates,
  }), [
    templates, tasks, streakStatus, loading, counters,
    markTask, unmarkTask, fetchTasks,
    dismissRecoveryPrompt,
    updateTemplate, deleteTemplate, addManualTemplate, reorderTemplates, resetTemplates,
  ]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <DailyShutdownModal />
    </Ctx.Provider>
  );
}
