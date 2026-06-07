/** Daily task `vocab_10` — add, edit, delete, format/fill cards, and AI tutor (counter `vocab_ai`). */
export const VOCAB_AI_DAILY_TARGET = 5;
export const VOCAB_AI_DAILY_LABEL = "Check words";
export const VOCAB_AI_COUNTER_KEY = "vocab_ai";
export const VOCAB_AI_TASK_ID = "vocab_10";

export function isVocabAiDailyComplete(count: number, target = VOCAB_AI_DAILY_TARGET): boolean {
  return count >= target;
}

/** Daily sidebar goal only — does not block AI practice. */
export function canIncrementVocabAiDaily(
  count: number,
  target = VOCAB_AI_DAILY_TARGET,
): boolean {
  return count < target;
}
