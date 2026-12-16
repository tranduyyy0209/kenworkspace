/**
 * Daily task: clear today's Mistake log, i.e. the wrong questions and paraphrase
 * cards due today, up to the daily limits (10 questions, 20 cards). Ticked
 * automatically from /ielts/mistakes; anything over the limit waits for tomorrow.
 */
export const IELTS_MISTAKE_LOG_DAILY_TASK_ID = "ielts_mistake_log";
export const IELTS_MISTAKE_LOG_DAILY_LABEL = "Mistake log";
export const IELTS_MISTAKE_LOG_HREF = "/ielts/mistakes";

export function markMistakeLogDailyTask(): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask(IELTS_MISTAKE_LOG_DAILY_TASK_ID),
  );
}
