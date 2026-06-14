"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { pathNeedsDailyCounterReconcile } from "@/lib/daily-task-reconcile-routes";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { useDailyTasks } from "./daily-tasks-context";

const RECONCILE_IDLE_TIMEOUT_MS = 8_000;

function deferReconcile(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: RECONCILE_IDLE_TIMEOUT_MS });
    return () => window.cancelIdleCallback(id);
  }
  const t = window.setTimeout(run, 2_000);
  return () => window.clearTimeout(t);
}

/** Reconcile counters only on feature routes that own counter sources. */
export function DailyTasksReconcileOnRoute() {
  const pathname = usePathname() ?? "";
  const { patchCounters } = useDailyTasks();
  const lastPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathNeedsDailyCounterReconcile(pathname)) return;
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;

    const date = dailyTaskLocalDate();
    const cancel = deferReconcile(() => {
      void (async () => {
        try {
          const res = await ieltsGuestFetch(
            `/api/daily-tasks/counters/reconcile?date=${date}`,
            { method: "POST" },
          );
          if (!res.ok) return;
          const data = (await res.json()) as { counters?: Record<string, number> };
          if (data.counters) patchCounters(data.counters);
        } catch {
          /* ignore */
        }
      })();
    });

    return cancel;
  }, [pathname, patchCounters]);

  return null;
}
