import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import { dailyTaskLocalDate } from "@/lib/daily-task-date";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import { VNEXPRESS_READ_COUNTER_KEY, VNEXPRESS_READ_TASK_ID } from "@/lib/daily-vnexpress-read";
import { FOOTBALL_READ_COUNTER_KEY, FOOTBALL_READ_TASK_ID } from "@/lib/daily-football-read";
import { YOUTUBE_WATCH_COUNTER_KEY, YOUTUBE_WATCH_TASK_ID } from "@/lib/daily-youtube-watch";
import {
  IELTS_READING_DAILY_TASK_ID,
  IELTS_READING_QUESTIONS_COUNTER_KEY,
} from "@/lib/daily-ielts-reading-task";
import {
  IELTS_LISTENING_DAILY_TASK_ID,
  IELTS_LISTENING_QUESTIONS_COUNTER_KEY,
} from "@/lib/daily-ielts-listening-task";
import {
  IELTS_WRITING_DAILY_TARGET_WORDS,
  IELTS_WRITING_DAILY_TASK_ID,
  IELTS_WRITING_WORDS_COUNTER_KEY,
} from "@/lib/daily-ielts-writing-task";

import {
  CHESS_ANALYSIS_DAILY_COUNTER_KEY,
  CHESS_ANALYSIS_DAILY_TASK_ID,
} from "@/lib/daily-task-defaults";

const marked = new Set<string>();

function localDate(): string {
  return dailyTaskLocalDate();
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
  [VNEXPRESS_READ_TASK_ID]: { counterKey: VNEXPRESS_READ_COUNTER_KEY },
  [FOOTBALL_READ_TASK_ID]: { counterKey: FOOTBALL_READ_COUNTER_KEY },
  [YOUTUBE_WATCH_TASK_ID]: { counterKey: YOUTUBE_WATCH_COUNTER_KEY },
  [IELTS_READING_DAILY_TASK_ID]: { counterKey: IELTS_READING_QUESTIONS_COUNTER_KEY },
  [IELTS_LISTENING_DAILY_TASK_ID]: { counterKey: IELTS_LISTENING_QUESTIONS_COUNTER_KEY },
  vocab_10: { counterKey: "vocab_ai" },
  vocab_practice_daily: { counterKey: "vocab_practice" },
  chess_puzzles_15: { counterKey: "chess" },
  [CHESS_ANALYSIS_DAILY_TASK_ID]: { counterKey: CHESS_ANALYSIS_DAILY_COUNTER_KEY },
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

const VNEXPRESS_READ_COUNT_STORAGE_PREFIX = "vnexpress_read_counted_v1_";

/** +1 toward the VnExpress daily read (distinct stories per day). */
export function tryIncrementVnexpressReadCounter(articleUrl: string): void {
  if (typeof window === "undefined") return;
  const trimmed = articleUrl.trim();
  if (!trimmed) return;
  const dedupeKey = `${VNEXPRESS_READ_COUNT_STORAGE_PREFIX}${localDate()}:${trimmed.toLowerCase()}`;
  if (localStorage.getItem(dedupeKey)) return;
  localStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter(VNEXPRESS_READ_COUNTER_KEY, VNEXPRESS_READ_TASK_ID);
}

/** +1 minute toward the YouTube daily watch (called per 60 s of playback). */
export function addYoutubeWatchMinute(): void {
  if (typeof window === "undefined") return;
  void incrementDailyCounter(YOUTUBE_WATCH_COUNTER_KEY, YOUTUBE_WATCH_TASK_ID);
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

const FOOTBALL_READ_COUNT_STORAGE_PREFIX = "football_read_counted_v1_";

/** +1 toward the Football daily read (distinct bongda.com.vn stories per day). */
export function tryIncrementFootballReadCounter(articleUrl: string): void {
  if (typeof window === "undefined") return;
  const trimmed = articleUrl.trim();
  if (!trimmed) return;
  const dedupeKey = `${FOOTBALL_READ_COUNT_STORAGE_PREFIX}${localDate()}:${trimmed.toLowerCase()}`;
  if (localStorage.getItem(dedupeKey)) return;
  localStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter(FOOTBALL_READ_COUNTER_KEY, FOOTBALL_READ_TASK_ID);
}


/** +N toward IELTS Reading daily task (13 questions, any passages). */
export async function addIeltsReadingQuestionCounter(
  delta: number,
): Promise<{ value: number; completed: boolean } | null> {
  if (delta <= 0) return null;
  return postCounter(IELTS_READING_QUESTIONS_COUNTER_KEY, IELTS_READING_DAILY_TASK_ID, {
    mode: "add",
    delta: Math.floor(delta),
  });
}

/** +N toward IELTS Listening daily task (10 questions, any parts). */
export async function addIeltsListeningQuestionCounter(
  delta: number,
): Promise<{ value: number; completed: boolean } | null> {
  if (delta <= 0) return null;
  return postCounter(IELTS_LISTENING_QUESTIONS_COUNTER_KEY, IELTS_LISTENING_DAILY_TASK_ID, {
    mode: "add",
    delta: Math.floor(delta),
  });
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

/** +1 when a vocab push gate word is passed in-app (once per word per day). */
export async function incrementVocabReminderCounter(): Promise<{
  value: number;
  completed: boolean;
} | null> {
  return postCounter("vocab_ai", "vocab_10", { mode: "increment" });
}

export function tryIncrementVocabReminderCounter(wordKey: string): void {
  if (typeof window === "undefined") return;
  const key = wordKey.trim().toLowerCase();
  if (!key) return;
  const dedupeKey = `vocab_ai_gate_counted_v1_${localDate()}:${key}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementVocabReminderCounter();
}

const CHESS_PUZZLE_COUNT_STORAGE_PREFIX = "chess_puzzle_counted_v1_";

/** +1 toward Solve puzzles (15/day) when a puzzle is solved (once per puzzle per day). */
export function tryIncrementChessPuzzleCounter(puzzleId: string): void {
  if (typeof window === "undefined") return;
  const id = puzzleId.trim();
  if (!id) return;
  const dedupeKey = `${CHESS_PUZZLE_COUNT_STORAGE_PREFIX}${localDate()}:${id}`;
  if (sessionStorage.getItem(dedupeKey)) return;
  sessionStorage.setItem(dedupeKey, "1");
  void incrementDailyCounter("chess", "chess_puzzles_15");
}

/** +1 toward Game analysis (3/day) each time a game review finishes. */
export function incrementChessAnalysisCounter(): void {
  if (typeof window === "undefined") return;
  void incrementDailyCounter(CHESS_ANALYSIS_DAILY_COUNTER_KEY, CHESS_ANALYSIS_DAILY_TASK_ID);
}
