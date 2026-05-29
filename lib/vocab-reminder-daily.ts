/** Daily task `vocab_reminder_daily` — open vocab push reminders (counter `vocab_reminder`). */
export const VOCAB_REMINDER_DAILY_TARGET = 10;
export const VOCAB_REMINDER_COUNTER_KEY = "vocab_reminder";
export const VOCAB_REMINDER_TASK_ID = "vocab_reminder_daily";

export function isVocabReminderDailyComplete(
  count: number,
  target = VOCAB_REMINDER_DAILY_TARGET,
): boolean {
  return count >= target;
}

export function canIncrementVocabReminderDaily(
  count: number,
  target = VOCAB_REMINDER_DAILY_TARGET,
): boolean {
  return count < target;
}
