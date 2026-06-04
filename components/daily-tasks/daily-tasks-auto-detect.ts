import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import {
  ENGOO_READ_COUNTER_KEY,
  ENGOO_READ_TASK_ID,
} from "@/lib/daily-engoo-read";
import {
  IELTS_WRITING_DAILY_TARGET_WORDS,
  IELTS_WRITING_DAILY_TASK_ID,
  IELTS_WRITING_WORDS_COUNTER_KEY,
} from "@/lib/daily-ielts-writing-task";
import {
  VOCAB_ADD_TASK_ID,
  VOCAB_SAVE_COUNTER_KEY,
} from "@/lib/vocab-save-daily-counter";
import {
  VOCAB_REMINDER_COUNTER_KEY,
  VOCAB_REMINDER_TASK_ID,
} from "@/lib/vocab-reminder-daily";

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

  ieltsGuestFetch("/api/daily-tasks", {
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
  [ENGOO_READ_TASK_ID]: { counterKey: ENGOO_READ_COUNTER_KEY },
  read_guardian: { counterKey: "guardian_read" },
  [VOCAB_ADD_TASK_ID]: { counterKey: VOCAB_SAVE_COUNTER_KEY },
  vocab_10: { counterKey: "vocab_ai" },
  vocab_practice_daily: { counterKey: "vocab_practice" },
  [VOCAB_REMINDER_TASK_ID]: { counterKey: VOCAB_REMINDER_COUNTER_KEY },
  chess_puzzles_15: { counterKey: "chess" },
  chess_game_puzzles_5: { counterKey: "chess_game" },
  diary_write: { counterKey: "diary_words" },
  [IELTS_WRITING_DAILY_TASK_ID]: { counterKey: IELTS_WRITING_WORDS_COUNTER_KEY },
};

async function postCounter(
  counterKey: string,
  taskKey: string,
  body: Record<string, unknown>,
): Promise<{ value: number; completed: boolean } | null> {
  if (typeof window === "undefined") return null;
  try {
    const res = await ieltsGuestFetch("/api/daily-tasks/counters", {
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

const ENGOO_READ_COUNT_STORAGE_PREFIX = "engoo_read_counted_v1_";

/** +1 toward Daily News daily read (one Engoo article per day). */
export function tryIncrementEngooReadCounter(masterId: string): void {
  if (typeof window === "undefined") return;
  const trimmed = masterId.trim();
  if (!trimmed) return;
  const dedupeKey = `${ENGOO_READ_COUNT_STORAGE_PREFIX}${localDate()}:${trimmed.toLowerCase()}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter(ENGOO_READ_COUNTER_KEY, ENGOO_READ_TASK_ID);
}

/** Publish Task 1 word total after writing autosave (server already set counter). */
export function publishIeltsWritingWordsCounter(
  value: number,
  completed: boolean,
): void {
  const key = `${localDate()}:${IELTS_WRITING_DAILY_TASK_ID}`;
  const metGoal = value >= IELTS_WRITING_DAILY_TARGET_WORDS;
  const completedNow = completed && metGoal;
  if (completedNow) marked.add(key);
  else marked.delete(key);
  broadcastDailyCounterUpdate({
    counterKey: IELTS_WRITING_WORDS_COUNTER_KEY,
    value,
    taskKey: IELTS_WRITING_DAILY_TASK_ID,
    completed: completedNow,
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

/** +1 after discussing one word with the vocab AI tutor. */
export async function incrementVocabAiCounter(): Promise<{
  value: number;
  completed: boolean;
} | null> {
  return postCounter("vocab_ai", "vocab_10", { mode: "increment" });
}

/** After server already incremented (e.g. flashcard API), sync all open Ken tabs. */
export function publishVocabAiCounterFromServer(
  value: number,
  completed: boolean,
): void {
  const key = `${localDate()}:vocab_10`;
  if (completed) marked.add(key);
  broadcastDailyCounterUpdate({
    counterKey: "vocab_ai",
    value,
    taskKey: "vocab_10",
    completed,
  });
}

/** +1 per completed practice card (cumulative across sessions today). */
export async function incrementVocabPracticeCounter(): Promise<{
  value: number;
  completed: boolean;
} | null> {
  return postCounter("vocab_practice", "vocab_practice_daily", {
    mode: "increment",
  });
}

const VOCAB_REMINDER_COUNT_STORAGE_PREFIX = "vocab_reminder_counted_v1_";

/** +1 when a vocab push reminder word is shown in-app (once per word per day). */
export async function incrementVocabReminderCounter(): Promise<{
  value: number;
  completed: boolean;
} | null> {
  return postCounter(VOCAB_REMINDER_COUNTER_KEY, VOCAB_REMINDER_TASK_ID, {
    mode: "increment",
  });
}

export function tryIncrementVocabReminderCounter(wordKey: string): void {
  if (typeof window === "undefined") return;
  const key = wordKey.trim().toLowerCase();
  if (!key) return;
  const dedupeKey = `${VOCAB_REMINDER_COUNT_STORAGE_PREFIX}${localDate()}:${key}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementVocabReminderCounter();
}

/** Lichess library puzzle solved (not from-my-games). */
export function incrementChessPuzzleCounter(): void {
  void incrementDailyCounter("chess", "chess_puzzles_15");
}

const CHESS_GAME_PUZZLE_COUNT_STORAGE_PREFIX = "chess_game_puzzle_counted_v1_";

/** +1 toward Game puzzles daily task when a `gp_*` puzzle is opened (once per puzzle per day). */
export function tryIncrementChessGamePuzzleCounter(puzzleId: string): void {
  if (typeof window === "undefined") return;
  const id = puzzleId.trim();
  if (!id.startsWith("gp_")) return;
  const dedupeKey = `${CHESS_GAME_PUZZLE_COUNT_STORAGE_PREFIX}${localDate()}:${id}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter("chess_game", "chess_game_puzzles_5");
}
