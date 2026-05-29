/** Daily task: practise at least one speaking question (saved for tutor). */
export const IELTS_SPEAKING_DAILY_TASK_ID = "ielts_speaking_practice";

export function markSpeakingPracticeDailyTask(): void {
  void import("@/components/daily-tasks/daily-tasks-auto-detect").then(({ markDailyTask }) =>
    markDailyTask(IELTS_SPEAKING_DAILY_TASK_ID),
  );
}
