/** Unified daily task: flashcard practice + in-app word gate share one counter. */
export const VOCAB_PRACTICE_DAILY_TARGET = 10;
export const VOCAB_PRACTICE_COUNTER_KEY = "vocab_practice";
export const VOCAB_PRACTICE_TASK_ID = "vocab_practice_daily";
export const VOCAB_PRACTICE_DAILY_LABEL = "Word practice";

export function isVocabPracticeDailyComplete(
  count: number,
  target = VOCAB_PRACTICE_DAILY_TARGET,
): boolean {
  return count >= target;
}

export function canIncrementVocabPracticeDaily(
  count: number,
  target = VOCAB_PRACTICE_DAILY_TARGET,
): boolean {
  return count < target;
}
