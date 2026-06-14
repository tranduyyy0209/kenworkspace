"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { DailyTasksProvider } from "@/components/daily-tasks/daily-tasks-context";
import { DailyTasksReconcileOnRoute } from "@/components/daily-tasks/daily-tasks-reconcile-on-route";
import { VocabPushGateLauncher } from "@/components/flashcards/VocabPushGateLauncher";
import { DAILY_TASKS_ACTIVATE_EVENT } from "@/lib/daily-tasks-activate";

function isFlashcardsPath(path: string): boolean {
  return path === "/flashcards" || path.startsWith("/flashcards/");
}

function readDailySectionOpen(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem("dailyTasksSectionOpen") === "true";
}

/** Mount DailyTasksProvider only when the daily sidebar section is opened or on /flashcards. */
export function DailyTasksShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (isFlashcardsPath(pathname) || readDailySectionOpen()) {
      setActive(true);
    }
  }, [pathname]);

  useEffect(() => {
    const onActivate = () => setActive(true);
    window.addEventListener(DAILY_TASKS_ACTIVATE_EVENT, onActivate);
    return () => window.removeEventListener(DAILY_TASKS_ACTIVATE_EVENT, onActivate);
  }, []);

  if (!active) {
    return <>{children}</>;
  }

  return (
    <DailyTasksProvider>
      <DailyTasksReconcileOnRoute />
      {children}
      {isFlashcardsPath(pathname) ? <VocabPushGateLauncher /> : null}
    </DailyTasksProvider>
  );
}
