import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";
import { DIARY_PATH } from "@/lib/diary-route";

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
    label: "Daily News",
    href: dailyNewsHubHref("engoo"),
    sort_order: 0,
    target_count: 1,
    is_default: true,
  },
  {
    id: "read_guardian",
    label: "The Guardian",
    href: dailyNewsHubHref("guardian"),
    sort_order: 1,
    target_count: 2,
    is_default: true,
  },
  {
    id: "ielts_reading_passage",
    label: "IELTS Reading",
    href: "/ielts-reading",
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
    id: "vocab_add_5",
    label: "New words",
    href: "/flashcards",
    sort_order: 4,
    target_count: 5,
    is_default: true,
  },
  {
    id: "vocab_10",
    label: "Vocabulary",
    href: "/flashcards",
    sort_order: 5,
    target_count: 10,
    is_default: true,
  },
  {
    id: "vocab_practice_daily",
    label: "Vocab practice",
    href: "/flashcards/practice",
    sort_order: 6,
    target_count: 10,
    is_default: true,
  },
  {
    id: "vocab_reminder_daily",
    label: "Word reminder",
    href: "/flashcards?vocabGate=1",
    sort_order: 7,
    target_count: 10,
    is_default: true,
  },
  {
    id: "chess_game_15_10",
    label: "Game 15|10",
    href: "/chess/play",
    sort_order: 8,
    target_count: 1,
    is_default: true,
  },
  {
    id: "chess_analyze_wrong",
    label: "Solve missed puzzles",
    href: "/chess/analysis",
    sort_order: 9,
    target_count: null,
    is_default: true,
  },
  {
    id: "chess_learn_chapter",
    label: "Learn chess",
    href: "https://learningchess.net",
    sort_order: 10,
    target_count: null,
    is_default: true,
  },
  {
    id: "chess_puzzles_15",
    label: "Solve puzzles",
    href: "/chess/puzzles",
    sort_order: 11,
    target_count: 15,
    is_default: true,
  },
  {
    id: "diary_write",
    label: "Diary",
    href: DIARY_PATH,
    sort_order: 12,
    target_count: 150,
    is_default: true,
  },
  {
    id: "ielts_speaking_practice",
    label: "IELTS Speaking",
    href: "/ielts-speaking",
    sort_order: 13,
    target_count: 1,
    is_default: true,
  },
  {
    id: "ielts_watch",
    label: "IELTS Writing",
    href: "/ielts-writing",
    sort_order: 14,
    target_count: 150,
    is_default: true,
  },
  { id: "meditation_10min", label: "10 min meditation", href: "/", sort_order: 15, target_count: null, is_default: true },
];

export const DEFAULT_DAILY_TASK_TEMPLATE_IDS = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => t.id);

export const CHESS_DAILY_TASK_TEMPLATES = DEFAULT_DAILY_TASK_TEMPLATES.filter((t) =>
  t.id.startsWith("chess_"),
);
