import { authFetch } from "@/lib/auth-context";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import {
  ENGOO_CALL_COUNTER_KEY,
  ENGOO_CALL_TASK_ID,
  ENGOO_CALL_TICK_SECONDS,
} from "@/lib/daily-engoo-call";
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
  [ENGOO_CALL_TASK_ID]: { counterKey: ENGOO_CALL_COUNTER_KEY },
  read_guardian: { counterKey: "guardian_read" },
  vocab_10: { counterKey: "vocab" },
  vocab_practice_daily: { counterKey: "vocab_practice" },
  vocab_sentence_5: { counterKey: "vocab_sentence" },
  chess_puzzles_15: { counterKey: "chess" },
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
    const key = `${localDate()}:${taskKey}`;
    if (data.completed) marked.add(key);
    broadcastDailyCounterUpdate({
      counterKey,
      value: data.value,
      taskKey,
      completed: data.completed,
    });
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

/** Add seconds while Daily News reading tutor call is connected. */
export function addEngooCallSeconds(seconds: number): void {
  if (seconds <= 0) return;
  void postCounter(ENGOO_CALL_COUNTER_KEY, ENGOO_CALL_TASK_ID, {
    mode: "add",
    delta: Math.floor(seconds),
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

const GUARDIAN_READ_COUNT_STORAGE_PREFIX = "guardian_read_counted_v1_";

/** +1 toward Guardian daily read (2 distinct articles per day). */
export function tryIncrementGuardianReadCounter(articleUrl: string): void {
  if (typeof window === "undefined") return;
  const trimmed = articleUrl.trim();
  if (!trimmed) return;
  const dedupeKey = `${GUARDIAN_READ_COUNT_STORAGE_PREFIX}${localDate()}:${trimmed.toLowerCase()}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter("guardian_read", "read_guardian");
}

export function incrementVocabCounter(): void {
  void incrementDailyCounter("vocab", "vocab_10");
}

/** After server already incremented (e.g. flashcard API), sync all open Ken tabs. */
export function publishVocabCounterFromServer(
  value: number,
  completed: boolean,
): void {
  const key = `${localDate()}:vocab_10`;
  if (completed) marked.add(key);
  broadcastDailyCounterUpdate({
    counterKey: "vocab",
    value,
    taskKey: "vocab_10",
    completed,
  });
}

/** One completed global practice round counts toward the daily practice task. */
export function incrementVocabPracticeCounter(): void {
  void incrementDailyCounter("vocab_practice", "vocab_practice_daily");
}

const SENTENCE_COUNT_STORAGE_PREFIX = "vocab_sentence_counted_v1_";

/**
 * +1 toward "5 correct sentences" only on explicit Check when status is good/minor.
 * Skips duplicate counts for the same sentence text on the same day.
 */
export function tryIncrementVocabSentenceCounter(
  sentence: string,
  status: "good" | "minor" | "wrong",
): void {
  if (typeof window === "undefined") return;
  if (status === "wrong") return;
  const trimmed = sentence.trim();
  if (trimmed.length < 8) return;
  const dedupeKey = `${SENTENCE_COUNT_STORAGE_PREFIX}${localDate()}:${trimmed.toLowerCase()}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter("vocab_sentence", "vocab_sentence_5");
}

export function incrementChessPuzzleCounter(): void {
  void incrementDailyCounter("chess", "chess_puzzles_15");
}
