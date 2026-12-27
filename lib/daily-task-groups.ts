/** Synthetic parent groups in the daily-tasks sidebar (not DB rows). */

import {
  counterKeyForTemplate,
  effectiveCounterTargetCount,
} from "@/lib/daily-task-counter-tasks";
import { isDailyTaskScheduledToday } from "@/lib/daily-task-schedule";

const READING_TASK_IDS = ["read_vnexpress", "read_football"] as const;

/** Mistake log is a task of its own (2026-12-22), beside the IELTS group, not in it. */
const IELTS_TASK_IDS = [
  "ielts_reading_passage",
  "ielts_listening_part",
  "ielts_speaking_practice",
  "ielts_watch",
] as const;

/** Tick-once tasks — sidebar shows 0/1 until completed (no counter progress). */
export const ONE_SHOT_DAILY_TASK_IDS = new Set<string>([
  "ielts_reading_passage",
  "ielts_listening_part",
  "ielts_watch",
  "ielts_speaking_practice",
]);

/** Empty since 2026-12-22: Check words is a part of Mistake log, Word practice is retired. */
const VOCAB_TASK_IDS = [] as readonly string[];

/**
 * Kept in the database (its counter still counts the day's words) but not listed:
 * Check words is one of Mistake log's parts since 2026-12-22.
 */
const MERGED_INTO_MISTAKE_LOG_TASK_IDS = ["vocab_10"] as const;
const MERGED_TASK_ID_SET = new Set<string>(MERGED_INTO_MISTAKE_LOG_TASK_IDS);

/** Removed from defaults — purged on template fetch for existing users. */
export const RETIRED_DAILY_TASK_IDS = [
  "youtube_learn_daily",
  "meditation_10min",
  "vocab_add_5",
  "vocab_reminder_daily",
  "vocab_sentence_5",
  "flashcards_10",
  "flashcards",
  "chess_game_15_10",
  "chess_analyze_wrong",
  "chess_game_puzzles_5",
  // Replaced by the Football reading task (read_football), 2026-12-06.
  "read_guardian",
  // Replaced by VnExpress International (read_vnexpress), 2026-12-06; Engoo stays in News.
  "read_engoo",
  // Choose-the-meaning quiz; Check words (write a sentence) covers vocabulary, 2026-12-22.
  "vocab_practice_daily",
  // A part of Mistake log since 2026-12-27.
  "ielts_speaking_redo",
] as const;

const RETIRED_DAILY_TASK_ID_SET = new Set<string>(RETIRED_DAILY_TASK_IDS);

/** Hide merged/legacy rows so Vocabulary group does not overlap "Other". */
export function isVisibleDailyTaskTemplate(id: string): boolean {
  return !RETIRED_DAILY_TASK_ID_SET.has(id) && !MERGED_TASK_ID_SET.has(id);
}

export function filterVisibleDailyTaskTemplates<T extends { id: string }>(
  templates: T[],
): T[] {
  return templates.filter((t) => isVisibleDailyTaskTemplate(t.id));
}

/** Chess daily tasks — same set every day (no weekend split). */
const CHESS_TASK_IDS = [
  "chess_learn_chapter",
  "chess_puzzles_15",
  "chess_game_analysis",
] as const;

export const READING_TASK_SET = new Set<string>(READING_TASK_IDS);
export const IELTS_TASK_SET = new Set<string>(IELTS_TASK_IDS);
export const VOCAB_TASK_SET = new Set<string>(VOCAB_TASK_IDS);
export const CHESS_TASK_SET = new Set<string>(CHESS_TASK_IDS);

export function isChessTaskActiveToday(taskId: string): boolean {
  if (!CHESS_TASK_SET.has(taskId)) return true;
  return true;
}

export function filterChessTasksForToday<T extends { id: string }>(
  chessTemplates: T[],
): T[] {
  return chessTemplates.filter((t) => isChessTaskActiveToday(t.id));
}

/** Default rows whose href users may customize (e.g. learningchess.net chapter URL). */
export const DAILY_TASK_HREF_EDITABLE_IDS = new Set<string>(["chess_learn_chapter"]);

export const LEGACY_CHESS_TASK_IDS = ["chess_puzzles_10", "chess_puzzles_5", "chess"] as const;

/** Not part of a built-in group (Reading/IELTS/Vocab/Chess) — may go in a custom group. */
export function isOtherDailyTaskId(id: string): boolean {
  return (
    !READING_TASK_SET.has(id) &&
    !IELTS_TASK_SET.has(id) &&
    !VOCAB_TASK_SET.has(id) &&
    !CHESS_TASK_SET.has(id)
  );
}

/** Sidebar "X remaining": one unit per parent group + each standalone task. */
export function countTopLevelRemaining(
  templates: { id: string; targetCount?: number | null; groupName?: string | null }[],
  tasks: { taskKey: string; completedAt: string | null }[],
  counters: Record<string, number> = {},
): number {
  const visible = filterVisibleDailyTaskTemplates(templates);
  const isDone = (tmpl: { id: string; targetCount?: number | null }) => {
    const counterKey = counterKeyForTemplate(tmpl.id, tmpl.targetCount);
    const target = effectiveCounterTargetCount(tmpl.id, tmpl.targetCount ?? null);
    if (counterKey && target != null) {
      const raw = counters[counterKey] ?? 0;
      return raw >= target;
    }
    return Boolean(tasks.find((t) => t.taskKey === tmpl.id)?.completedAt);
  };

  const groupRemaining = (items: typeof visible) => {
    if (items.length === 0) return 0;
    return items.every((t) => isDone(t)) ? 0 : 1;
  };

  const reading = visible.filter((t) => READING_TASK_SET.has(t.id));
  const ielts = visible.filter((t) => IELTS_TASK_SET.has(t.id) && isDailyTaskScheduledToday(t.id));
  const vocab = visible.filter((t) => VOCAB_TASK_SET.has(t.id));
  const chess = visible.filter(
    (t) => CHESS_TASK_SET.has(t.id) && isChessTaskActiveToday(t.id),
  );
  const other = visible.filter((t) => isOtherDailyTaskId(t.id) && isDailyTaskScheduledToday(t.id));
  const ungrouped = other.filter((t) => !t.groupName?.trim());
  const customGroups = new Map<string, typeof visible>();
  for (const t of other) {
    const key = t.groupName?.trim().toLowerCase();
    if (!key) continue;
    customGroups.set(key, [...(customGroups.get(key) ?? []), t]);
  }

  return (
    groupRemaining(reading) +
    groupRemaining(ielts) +
    groupRemaining(vocab) +
    groupRemaining(chess) +
    [...customGroups.values()].reduce((n, g) => n + groupRemaining(g), 0) +
    ungrouped.filter((t) => !isDone(t)).length
  );
}
