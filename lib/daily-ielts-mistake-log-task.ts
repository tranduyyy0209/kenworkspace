/**
 * Daily task: Mistake log, counted 0/5 by its Today tiles: Check words (5 words,
 * a sentence each), the wrong questions and paraphrase cards due today up to the
 * daily limits (5 questions, 10 cards), spelling (the words due, or one Part 1
 * drill round on a day with none), and wrong sentences from the diary (up to 8).
 * Counted automatically from /ielts/mistakes; anything over the limit waits for tomorrow.
 */
export const IELTS_MISTAKE_LOG_DAILY_TASK_ID = "ielts_mistake_log";
export const IELTS_MISTAKE_LOG_DAILY_LABEL = "Mistake log";
export const IELTS_MISTAKE_LOG_HREF = "/ielts/mistakes";
/** One per Today tile (Check words, Redo, Paraphrases, Spelling, Diary): the task shows 0/5 → 5/5. */
export const IELTS_MISTAKE_LOG_DAILY_TARGET = 5;
export const IELTS_MISTAKE_LOG_COUNTER_KEY = "mistake_log";

/** Today's tiles done so far (0–5); the task completes at 5. Never goes down. */
export function syncMistakeLogDailyTask(tilesDone: number): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ syncMistakeLogCounter }) =>
    syncMistakeLogCounter(tilesDone),
  );
}
