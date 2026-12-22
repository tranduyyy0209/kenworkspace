/**
 * Daily task: clear today's Mistake log, i.e. its three Today tiles: the wrong
 * questions and paraphrase cards due today up to the daily limits (7 questions,
 * 15 cards), and spelling (words due + one Part 1 drill round). Ticked
 * automatically from /ielts/mistakes; anything over the limit waits for tomorrow.
 */
export const IELTS_MISTAKE_LOG_DAILY_TASK_ID = "ielts_mistake_log";
export const IELTS_MISTAKE_LOG_DAILY_LABEL = "Mistake log";
export const IELTS_MISTAKE_LOG_HREF = "/ielts/mistakes";
/** One per Today tile (Redo, Paraphrases, Spelling): the task shows 0/3 → 3/3. */
export const IELTS_MISTAKE_LOG_DAILY_TARGET = 3;
export const IELTS_MISTAKE_LOG_COUNTER_KEY = "mistake_log";

/** Today's tiles done so far (0–3); the task completes at 3. Never goes down. */
export function syncMistakeLogDailyTask(tilesDone: number): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ syncMistakeLogCounter }) =>
    syncMistakeLogCounter(tilesDone),
  );
}
