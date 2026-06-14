export const DAILY_TASKS_ACTIVATE_EVENT = "daily-tasks-activate";

export function notifyDailyTasksActivate(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(DAILY_TASKS_ACTIVATE_EVENT));
}
