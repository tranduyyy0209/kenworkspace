import {
  VOCAB_PRACTICE_COUNTER_KEY,
  VOCAB_PRACTICE_DAILY_TARGET,
  VOCAB_PRACTICE_TASK_ID,
  canIncrementVocabPracticeDaily,
  isVocabPracticeDailyComplete,
} from "@/lib/vocab-practice-daily";

/** @deprecated Merged into {@link VOCAB_PRACTICE_TASK_ID} — use vocab-practice-daily.ts */
export const VOCAB_REMINDER_DAILY_TARGET = VOCAB_PRACTICE_DAILY_TARGET;
export const VOCAB_REMINDER_COUNTER_KEY = VOCAB_PRACTICE_COUNTER_KEY;
export const VOCAB_REMINDER_TASK_ID = VOCAB_PRACTICE_TASK_ID;

export const isVocabReminderDailyComplete = isVocabPracticeDailyComplete;
export const canIncrementVocabReminderDaily = canIncrementVocabPracticeDaily;
