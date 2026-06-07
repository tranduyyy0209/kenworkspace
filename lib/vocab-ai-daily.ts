/** Daily task `vocab_10` — check words via gate popup, card edits, and AI tutor (counter `vocab_ai`). */
export const VOCAB_AI_DAILY_TARGET = 5;
export const VOCAB_AI_DAILY_LABEL = "Check words";
/** Opens Word reminder popup on the flashcards page. */
export const VOCAB_AI_DAILY_HREF = "/flashcards?vocabGate=1";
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
