/** Synthetic parent groups in the daily-tasks sidebar (not DB rows). */

export const READ_ARTICLE_TASK_IDS = [
  "read_engoo",
  "read_hbr",
  "read_guardian",
] as const;

export const VOCAB_TASK_IDS = [
  "vocab_10",
  "vocab_practice_daily",
  "vocab_sentence_5",
] as const;

export const CHESS_TASK_IDS = [
  "chess_game_15_10",
  "chess_analyze_wrong",
  "chess_learn_chapter",
  "chess_puzzles_15",
] as const;

export const READ_ARTICLE_TASK_SET = new Set<string>(READ_ARTICLE_TASK_IDS);
export const VOCAB_TASK_SET = new Set<string>(VOCAB_TASK_IDS);
export const CHESS_TASK_SET = new Set<string>(CHESS_TASK_IDS);

/** Default rows whose href users may customize (e.g. learningchess.net chapter URL). */
export const DAILY_TASK_HREF_EDITABLE_IDS = new Set<string>(["chess_learn_chapter"]);

export const LEGACY_CHESS_TASK_IDS = ["chess_puzzles_10", "chess_puzzles_5", "chess"] as const;
