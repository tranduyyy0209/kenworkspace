import { authFetch } from "@/lib/auth-context";
import {
  IELTS_WATCH_COUNTER_KEY,
  IELTS_WATCH_TASK_ID,
} from "@/lib/daily-ielts-watch";

const marked = new Set<string>();

function localDate(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Fire-and-forget: mark a daily task as completed via API. Deduplicates within the session. */
export function markDailyTask(taskKey: string): void {
  const key = `${localDate()}:${taskKey}`;
  if (marked.has(key)) return;
  marked.add(key);

  window.dispatchEvent(
    new CustomEvent("daily-task-auto-detected", {
      detail: { taskKey, completedAt: new Date().toISOString() },
    }),
  );

  authFetch("/api/daily-tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ taskKey, completed: true, autoDetected: true, date: localDate() }),
  }).catch(() => {
    marked.delete(key);
  });
}

export type CounterTaskConfig = {
  counterKey: string;
};

/** Counter-backed tasks — threshold lives on template `target_count`. */
export const COUNTER_TASKS: Record<string, CounterTaskConfig> = {
  vocab_10: { counterKey: "vocab" },
  chess_puzzles_10: { counterKey: "chess" },
  diary_write: { counterKey: "diary_words" },
  [IELTS_WATCH_TASK_ID]: { counterKey: IELTS_WATCH_COUNTER_KEY },
};

async function postCounter(
  counterKey: string,
  taskKey: string,
  body: Record<string, unknown>,
): Promise<{ value: number; completed: boolean } | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await authFetch("/api/daily-tasks/counters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ counterKey, taskKey, date: localDate(), ...body }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { value: number; completed: boolean };
    window.dispatchEvent(
      new CustomEvent("daily-counter-updated", {
        detail: { counterKey, value: data.value },
      }),
    );
    if (data.completed) {
      const key = `${localDate()}:${taskKey}`;
      marked.add(key);
      window.dispatchEvent(
        new CustomEvent("daily-task-auto-detected", {
          detail: { taskKey, completedAt: new Date().toISOString() },
        }),
      );
    }
    return data;
  } catch {
    return null;
  }
}

async function incrementDailyCounter(counterKey: string, taskKey: string): Promise<void> {
  await postCounter(counterKey, taskKey, { mode: "increment" });
}

/** Set counter to max(current, value) — used for diary word count. */
export function syncDiaryWordCounter(wordCount: number): void {
  void postCounter("diary_words", "diary_write", {
    mode: "setMax",
    value: Math.max(0, Math.floor(wordCount)),
  });
}

/** Add play seconds while IELTS folder clip is playing. */
export function addIeltsWatchSeconds(seconds: number): void {
  if (seconds <= 0) return;
  void postCounter(IELTS_WATCH_COUNTER_KEY, IELTS_WATCH_TASK_ID, {
    mode: "add",
    delta: Math.floor(seconds),
  });
}

export function incrementVocabCounter(): void {
  void incrementDailyCounter("vocab", "vocab_10");
}

export function incrementChessPuzzleCounter(): void {
  void incrementDailyCounter("chess", "chess_puzzles_10");
}
