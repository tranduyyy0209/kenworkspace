import { localDateYmd } from "@/lib/diary-note-utils";
import { splitDiaryPromptBlock } from "@/lib/diary-body-block";

/** Minimum words for daily task completion (synced to diary_words counter). */
export const DIARY_WORD_GOAL = 150;
/** Stretch goal — bonus dopamine, not required */
export const DIARY_WORD_BONUS = 240;

function prevYmd(ymd: string): string | null {
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const d = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  d.setDate(d.getDate() - 1);
  return localDateYmd(d);
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Labels from quick-mode templates — not counted toward the word goal. */
const DIARY_TEMPLATE_LABEL_PATTERNS = [
  /Today in 3 bullets:\s*/gi,
  /Today in one line:\s*/gi,
  /Mood:\s*/gi,
  /Because:\s*/gi,
];

function countPlainTextWords(text: string): number {
  if (!text.trim()) {
    return 0;
  }
  return text
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => {
      if (/^[\p{P}\p{S}]+$/u.test(w)) {
        return false;
      }
      if (/^\p{Extended_Pictographic}+$/u.test(w)) {
        return false;
      }
      return true;
    }).length;
}

/** Strip tags and count all words (stats / weekly totals). */
export function countWordsFromHtml(html: string): number {
  return countPlainTextWords(htmlToPlainText(html));
}

/**
 * Words that count toward the daily task goal. Excludes the prompt line and
 * quick-mode labels (bullets / mood / one line); keeps what you type under them.
 */
export function countDiaryGoalWords(html: string): number {
  const { restHtml } = splitDiaryPromptBlock(html);
  let text = htmlToPlainText(restHtml);
  for (const pattern of DIARY_TEMPLATE_LABEL_PATTERNS) {
    text = text.replace(pattern, " ");
  }
  return countPlainTextWords(text);
}

export type DiaryStreakInfo = {
  streak: number;
  wroteToday: boolean;
  atRisk: boolean;
};

export function computeDiaryStreak(
  diaryDates: Iterable<string | null | undefined>,
  todayYmd = localDateYmd(new Date()),
): DiaryStreakInfo {
  const set = new Set<string>();
  for (const d of diaryDates) {
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      set.add(d);
    }
  }
  const wroteToday = set.has(todayYmd);
  let cursor: string | null = wroteToday ? todayYmd : prevYmd(todayYmd);
  let streak = 0;
  while (cursor && set.has(cursor)) {
    streak += 1;
    cursor = prevYmd(cursor);
  }
  return {
    streak,
    wroteToday,
    atRisk: streak > 0 && !wroteToday,
  };
}

export type DiaryEntryWords = {
  diaryDate: string | null;
  body: string;
};

export function wordsForDiaryDate(
  entries: DiaryEntryWords[],
  ymd: string,
): number {
  const e = entries.find((x) => x.diaryDate === ymd);
  if (!e) return 0;
  return countWordsFromHtml(e.body);
}

export type YesterdayCompare = {
  yesterdayWords: number;
  delta: number;
  moreThanYesterday: boolean;
};

export function compareToYesterday(
  entries: DiaryEntryWords[],
  todayYmd: string,
  todayWordCount: number,
): YesterdayCompare | null {
  const y = prevYmd(todayYmd);
  if (!y) return null;
  const yesterdayWords = wordsForDiaryDate(entries, y);
  if (yesterdayWords === 0 && todayWordCount === 0) return null;
  const delta = todayWordCount - yesterdayWords;
  return {
    yesterdayWords,
    delta,
    moreThanYesterday: delta > 0 && todayWordCount >= DIARY_WORD_GOAL,
  };
}

export type WeeklyDiaryStats = {
  entryCount: number;
  totalWords: number;
  dayKeys: string[];
};

export function computeWeeklyDiaryStats(
  entries: DiaryEntryWords[],
  todayYmd = localDateYmd(new Date()),
): WeeklyDiaryStats {
  const parts = todayYmd.split("-").map(Number);
  const end = new Date(parts[0]!, parts[1]! - 1, parts[2]!);
  const dayKeys: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(end);
    d.setDate(d.getDate() - i);
    dayKeys.push(localDateYmd(d));
  }
  const set = new Set(dayKeys);
  let entryCount = 0;
  let totalWords = 0;
  for (const e of entries) {
    if (!e.diaryDate || !set.has(e.diaryDate)) continue;
    entryCount += 1;
    totalWords += countWordsFromHtml(e.body);
  }
  return { entryCount, totalWords, dayKeys };
}
