"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DailyTasksProvider } from "@/components/daily-tasks/daily-tasks-context";
import { DailyTasksReconcileOnRoute } from "@/components/daily-tasks/daily-tasks-reconcile-on-route";
import { VocabPushGateLauncher } from "@/components/flashcards/VocabPushGateLauncher";
import { useAuth } from "@/lib/auth-context";
import { DAILY_TASKS_ACTIVATE_EVENT } from "@/lib/daily-tasks-activate";

function readDailySectionOpen(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("dailyTasksSectionOpen") === "true";
}

/** Daily tasks for signed-in users, so vocab gate popups and daily counters work app-wide. */
export function DailyTasksShell({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!isLoading && user) {
      setActive(true);
      return;
    }
    if (readDailySectionOpen()) {
      setActive(true);
    }
  }, [isLoading, user]);

  useEffect(() => {
    const onActivate = () => setActive(true);
    window.addEventListener(DAILY_TASKS_ACTIVATE_EVENT, onActivate);
    return () => window.removeEventListener(DAILY_TASKS_ACTIVATE_EVENT, onActivate);
  }, []);

  // Always around the page: adding it later would load the whole page a second time.
  return (
    <DailyTasksProvider enabled={active}>
      {active ? <DailyTasksReconcileOnRoute /> : null}
      {children}
      {active && user ? <VocabPushGateLauncher /> : null}
    </DailyTasksProvider>
  );
}
