import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";

export type DailyTaskDefaultSeed = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: true;
};

export const DEFAULT_DAILY_TASK_TEMPLATES: DailyTaskDefaultSeed[] = [
  {
    id: "read_engoo",
    label: "Daily News (5 min AI call)",
    href: dailyNewsHubHref("engoo"),
    sort_order: 0,
    target_count: 300,
    is_default: true,
  },
  {
    id: "read_guardian",
    label: "The Guardian (2 articles)",
    href: dailyNewsHubHref("guardian"),
    sort_order: 1,
    target_count: 2,
    is_default: true,
  },
  {
    id: "ielts_reading_passage",
    label: "IELTS Reading (1 Passage)",
    href: "/ielts-reading",
    sort_order: 2,
    target_count: null,
    is_default: true,
  },
  {
    id: "ielts_listening_part",
    label: "IELTS Listening (1 Part)",
    href: "/listening",
    sort_order: 3,
    target_count: null,
    is_default: true,
  },
  { id: "vocab_10", label: "Save 5 words", href: "/flashcards", sort_order: 4, target_count: 5, is_default: true },
  {
    id: "vocab_practice_daily",
    label: "1 vocab practice",
    href: "/flashcards/practice",
    sort_order: 5,
    target_count: 1,
    is_default: true,
  },
  {
    id: "vocab_sentence_5",
    label: "5 correct sentences",
    href: "/flashcards",
    sort_order: 6,
    target_count: 5,
    is_default: true,
  },
  { id: "chess_game_15_10", label: "1 game 15|10", href: "/chess/play", sort_order: 7, target_count: null, is_default: true },
  {
    id: "chess_analyze_wrong",
    label: "Analyze game & solve missed puzzles",
    href: "/chess/analysis",
    sort_order: 8,
    target_count: null,
    is_default: true,
  },
  {
    id: "chess_learn_chapter",
    label: "Learn 1 new chapter",
    href: "https://learningchess.net",
    sort_order: 9,
    target_count: null,
    is_default: true,
  },
  { id: "chess_puzzles_15", label: "Solve 15 puzzles", href: "/chess/puzzles", sort_order: 10, target_count: 15, is_default: true },
  { id: "diary_write", label: "Write diary (50 words)", href: "/notes/diary", sort_order: 11, target_count: 50, is_default: true },
  { id: "ielts_watch", label: "IELTS Writing", href: "/watch", sort_order: 12, target_count: 3600, is_default: true },
  { id: "meditation_10min", label: "10 min meditation", href: "/", sort_order: 13, target_count: null, is_default: true },
];

export const DEFAULT_DAILY_TASK_TEMPLATE_IDS = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => t.id);

export const CHESS_DAILY_TASK_TEMPLATES = DEFAULT_DAILY_TASK_TEMPLATES.filter((t) =>
  t.id.startsWith("chess_"),
);
