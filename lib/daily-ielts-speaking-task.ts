/** Daily task: complete one full IELTS Speaking part (all questions in Part 1, 2, or 3). */
export const IELTS_SPEAKING_DAILY_TASK_ID = "ielts_speaking_practice";

export function markSpeakingPracticeDailyTask(): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask(IELTS_SPEAKING_DAILY_TASK_ID),
  );
}
