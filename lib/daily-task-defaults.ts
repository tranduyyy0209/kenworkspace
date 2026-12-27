import {
  SPEAKING_REDO_DAILY_LABEL,
  SPEAKING_REDO_DAILY_TASK_ID,
  SPEAKING_REDO_HREF,
} from "@/lib/speaking-mistakes/shared";
import {
  FOOTBALL_READ_DAILY_LABEL,
  FOOTBALL_READ_DAILY_TARGET,
  FOOTBALL_READ_TASK_ID,
} from "@/lib/daily-football-read";
import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";
import {
  VNEXPRESS_READ_DAILY_LABEL,
  VNEXPRESS_READ_DAILY_TARGET,
  VNEXPRESS_READ_TASK_ID,
} from "@/lib/daily-vnexpress-read";
import { DIARY_PATH } from "@/lib/diary-route";
import { VOCAB_AI_DAILY_HREF, VOCAB_AI_DAILY_LABEL } from "@/lib/vocab-ai-daily";
import {
  IELTS_MISTAKE_LOG_DAILY_LABEL,
  IELTS_MISTAKE_LOG_DAILY_TARGET,
  IELTS_MISTAKE_LOG_DAILY_TASK_ID,
  IELTS_MISTAKE_LOG_HREF,
} from "@/lib/daily-ielts-mistake-log-task";

/** Lichess library + game (`gp_*`) puzzles share one daily counter. */
/** 2026-12-17: 10 → 5 (10 took too long). */
export const CHESS_PUZZLES_DAILY_TARGET = 5;

/** Game Analysis: +1 each time a Stockfish review finishes. */
export const CHESS_ANALYSIS_DAILY_TASK_ID = "chess_game_analysis";
export const CHESS_ANALYSIS_DAILY_COUNTER_KEY = "chess_analysis";
export const CHESS_ANALYSIS_DAILY_TARGET = 1;
export const CHESS_ANALYSIS_DAILY_LABEL = "Game analysis";

export type DailyTaskDefaultSeed = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: true;
};

const DEFAULT_DAILY_TASK_TEMPLATE_LIST: DailyTaskDefaultSeed[] = [
  {
    id: VNEXPRESS_READ_TASK_ID,
    label: VNEXPRESS_READ_DAILY_LABEL,
    href: dailyNewsHubHref("vnexpress"),
    sort_order: 0,
    target_count: VNEXPRESS_READ_DAILY_TARGET,
    is_default: true,
  },
  {
    id: FOOTBALL_READ_TASK_ID,
    label: FOOTBALL_READ_DAILY_LABEL,
    href: dailyNewsHubHref("bongda"),
    sort_order: 1,
    target_count: FOOTBALL_READ_DAILY_TARGET,
    is_default: true,
  },
  {
    // Before Reading: clear yesterday's mistakes first, then take on new questions.
    id: IELTS_MISTAKE_LOG_DAILY_TASK_ID,
    label: IELTS_MISTAKE_LOG_DAILY_LABEL,
    href: IELTS_MISTAKE_LOG_HREF,
    sort_order: 2,
    target_count: IELTS_MISTAKE_LOG_DAILY_TARGET,
    is_default: true,
  },
  {
    id: "ielts_reading_passage",
    label: "IELTS Reading",
    href: "/reading",
    sort_order: 2,
    target_count: 1,
    is_default: true,
  },
  {
    id: "ielts_listening_part",
    label: "IELTS Listening",
    href: "/listening",
    sort_order: 3,
    target_count: 1,
    is_default: true,
  },
  {
    id: "vocab_10",
    label: VOCAB_AI_DAILY_LABEL,
    href: VOCAB_AI_DAILY_HREF,
    sort_order: 4,
    target_count: 5,
    is_default: true,
  },
  {
    id: "vocab_practice_daily",
    label: "Word practice",
    href: "/flashcards/practice",
    sort_order: 5,
    target_count: 5,
    is_default: true,
  },
  {
    id: "chess_learn_chapter",
    label: "Learn chess",
    href: "https://learningchess.net",
    sort_order: 8,
    target_count: null,
    is_default: true,
  },
  {
    id: "chess_puzzles_15",
    label: "Solve puzzles",
    href: "/chess/puzzles",
    sort_order: 9,
    target_count: CHESS_PUZZLES_DAILY_TARGET,
    is_default: true,
  },
  {
    id: CHESS_ANALYSIS_DAILY_TASK_ID,
    label: CHESS_ANALYSIS_DAILY_LABEL,
    href: "/chess/analysis",
    sort_order: 10,
    target_count: CHESS_ANALYSIS_DAILY_TARGET,
    is_default: true,
  },
  {
    id: "diary_write",
    label: "Diary",
    href: DIARY_PATH,
    sort_order: 11,
    target_count: 150,
    is_default: true,
  },
  {
    id: "ielts_speaking_practice",
    label: "IELTS Speaking",
    href: "/ielts/speaking",
    sort_order: 12,
    target_count: 1,
    is_default: true,
  },
  {
    // Mistakes from Speaking answers, said again out loud (~3 min).
    id: SPEAKING_REDO_DAILY_TASK_ID,
    label: SPEAKING_REDO_DAILY_LABEL,
    href: SPEAKING_REDO_HREF,
    sort_order: 13,
    target_count: 1,
    is_default: true,
  },
  {
    id: "ielts_watch",
    label: "IELTS Writing",
    href: "/ielts/writing",
    sort_order: 13,
    target_count: 1,
    is_default: true,
  },
];

/** sort_order follows list order, so inserting a task never leaves two at the same place. */
export const DEFAULT_DAILY_TASK_TEMPLATES: DailyTaskDefaultSeed[] = DEFAULT_DAILY_TASK_TEMPLATE_LIST.map(
  (t, i) => ({ ...t, sort_order: i }),
);

export const DEFAULT_DAILY_TASK_TEMPLATE_IDS = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => t.id);

export const CHESS_DAILY_TASK_TEMPLATES = DEFAULT_DAILY_TASK_TEMPLATES.filter((t) =>
  t.id.startsWith("chess_"),
);
