import type { TaskTemplate } from "@/components/daily-tasks/daily-tasks-context";

const CACHE_KEY = "ken_daily_templates_v1";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

type TemplatesCacheEntry = {
  userId: string;
  templates: TaskTemplate[];
  fetchedAt: number;
};

export function readDailyTemplatesCache(userId: string): TaskTemplate[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const entry = JSON.parse(raw) as TemplatesCacheEntry;
    if (entry.userId !== userId) return null;
    if (Date.now() - entry.fetchedAt > CACHE_TTL_MS) return null;
    if (!Array.isArray(entry.templates) || entry.templates.length === 0) return null;
    return entry.templates;
  } catch {
    return null;
  }
}

export function writeDailyTemplatesCache(
  userId: string,
  templates: TaskTemplate[],
): void {
  if (typeof window === "undefined" || templates.length === 0) return;
  try {
    const entry: TemplatesCacheEntry = {
      userId,
      templates,
      fetchedAt: Date.now(),
    };
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    /* ignore quota */
  }
}

export function clearDailyTemplatesCache(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(CACHE_KEY);
  } catch {
    /* ignore */
  }
}

const RECONCILE_PREFIX = "ken_daily_reconcile_v1_";

export function wasDailyReconciledToday(userId: string, date: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(`${RECONCILE_PREFIX}${userId}_${date}`) === "1";
  } catch {
    return false;
  }
}

export function markDailyReconciledToday(userId: string, date: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`${RECONCILE_PREFIX}${userId}_${date}`, "1");
  } catch {
    /* ignore */
  }
}

const TEMPLATES_MIGRATE_PREFIX = "ken_daily_templates_migrated_v1_";

export function wasTemplatesMigrated(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(`${TEMPLATES_MIGRATE_PREFIX}${userId}`) === "1";
  } catch {
    return false;
  }
}

export function markTemplatesMigrated(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`${TEMPLATES_MIGRATE_PREFIX}${userId}`, "1");
  } catch {
    /* ignore */
  }
}

export function clearDailyReconcileMark(userId: string, date: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(`${RECONCILE_PREFIX}${userId}_${date}`);
  } catch {
    /* ignore */
  }
}

/* ── Full bootstrap snapshot (localStorage: survives new tabs / restarts) ──
 * Painted instantly on load, then replaced by the network bootstrap. */
const BOOTSTRAP_KEY = "ken_daily_bootstrap_v1";

export type DailyBootstrapSnapshot = {
  userId: string;
  date: string;
  templates: TaskTemplate[];
  tasks: { taskKey: string; completedAt: string | null }[];
  counters: Record<string, number>;
  streak: unknown;
};

export function readDailyBootstrapCache(userId: string): DailyBootstrapSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BOOTSTRAP_KEY);
    if (!raw) return null;
    const snap = JSON.parse(raw) as DailyBootstrapSnapshot;
    if (snap.userId !== userId || !Array.isArray(snap.templates) || !snap.templates.length) return null;
    return snap;
  } catch {
    return null;
  }
}

export function writeDailyBootstrapCache(snap: DailyBootstrapSnapshot): void {
  if (typeof window === "undefined" || !snap.templates.length) return;
  try {
    localStorage.setItem(BOOTSTRAP_KEY, JSON.stringify(snap));
  } catch {
    /* ignore quota */
  }
}
