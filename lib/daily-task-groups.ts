/** Synthetic parent groups in the daily-tasks sidebar (not DB rows). */

export const READING_TASK_IDS = ["read_engoo", "read_guardian"] as const;

export const IELTS_TASK_IDS = [
  "ielts_reading_passage",
  "ielts_listening_part",
  "ielts_watch",
] as const;

/** Tick-once tasks — sidebar shows 0/1 until completed. */
export const ONE_SHOT_DAILY_TASK_IDS = new Set<string>([
  "ielts_reading_passage",
  "ielts_listening_part",
]);

export const VOCAB_TASK_IDS = [
  "vocab_10",
  "vocab_practice_daily",
] as const;

/** Removed from defaults — purged on template fetch for existing users. */
export const RETIRED_DAILY_TASK_IDS = ["vocab_sentence_5"] as const;

export const CHESS_TASK_IDS = [
  "chess_game_15_10",
  "chess_analyze_wrong",
  "chess_learn_chapter",
  "chess_puzzles_15",
] as const;

export const READING_TASK_SET = new Set<string>(READING_TASK_IDS);
export const IELTS_TASK_SET = new Set<string>(IELTS_TASK_IDS);
export const VOCAB_TASK_SET = new Set<string>(VOCAB_TASK_IDS);
export const CHESS_TASK_SET = new Set<string>(CHESS_TASK_IDS);

/** Default rows whose href users may customize (e.g. learningchess.net chapter URL). */
export const DAILY_TASK_HREF_EDITABLE_IDS = new Set<string>(["chess_learn_chapter"]);

export const LEGACY_CHESS_TASK_IDS = ["chess_puzzles_10", "chess_puzzles_5", "chess"] as const;

function isOtherDailyTaskId(id: string): boolean {
  return (
    !READING_TASK_SET.has(id) &&
    !IELTS_TASK_SET.has(id) &&
    !VOCAB_TASK_SET.has(id) &&
    !CHESS_TASK_SET.has(id)
  );
}

/** Sidebar "X remaining": one unit per parent group + each standalone task. */
export function countTopLevelRemaining(
  templates: { id: string }[],
  tasks: { taskKey: string; completedAt: string | null }[],
): number {
  const isDone = (id: string) =>
    Boolean(tasks.find((t) => t.taskKey === id)?.completedAt);

  const groupRemaining = (items: { id: string }[]) => {
    if (items.length === 0) return 0;
    return items.every((t) => isDone(t.id)) ? 0 : 1;
  };

  const reading = templates.filter((t) => READING_TASK_SET.has(t.id));
  const ielts = templates.filter((t) => IELTS_TASK_SET.has(t.id));
  const vocab = templates.filter((t) => VOCAB_TASK_SET.has(t.id));
  const chess = templates.filter((t) => CHESS_TASK_SET.has(t.id));
  const other = templates.filter((t) => isOtherDailyTaskId(t.id));

  return (
    groupRemaining(reading) +
    groupRemaining(ielts) +
    groupRemaining(vocab) +
    groupRemaining(chess) +
    other.filter((t) => !isDone(t.id)).length
  );
}
