/** Sync daily counter UI across tabs / define-popup bookmarklet window. */
export const DAILY_COUNTER_BC = "ken-daily-counter-v1";
export const DAILY_COUNTER_STORAGE_PING = "ken-daily-counter-ping";

export type DailyCounterBroadcastDetail = {
  counterKey: string;
  value: number;
  taskKey?: string;
  completed?: boolean;
};

export function broadcastDailyCounterUpdate(detail: DailyCounterBroadcastDetail): void {
  if (typeof window === "undefined") return;

  window.dispatchEvent(
    new CustomEvent("daily-counter-updated", { detail }),
  );

  if (detail.completed && detail.taskKey) {
    window.dispatchEvent(
      new CustomEvent("daily-task-auto-detected", {
        detail: { taskKey: detail.taskKey, completedAt: new Date().toISOString() },
      }),
    );
  }

  try {
    const bc = new BroadcastChannel(DAILY_COUNTER_BC);
    bc.postMessage(detail);
    bc.close();
  } catch {
    /* BroadcastChannel unsupported */
  }

  try {
    localStorage.setItem(DAILY_COUNTER_STORAGE_PING, String(Date.now()));
  } catch {
    /* private mode */
  }
}
