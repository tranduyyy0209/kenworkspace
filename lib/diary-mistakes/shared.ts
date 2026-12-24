/**
 * Diary mistakes: wrong phrases from the user's own diary, retyped in the
 * Mistake log until they are right twice. Types, grading and schedule, shared
 * by the API and the UI.
 */
import { addCalendarDaysYmd, appLocalDateYmd } from "@/lib/app-timezone";

export const DIARY_MISTAKE_KINDS = ["feeling", "verb", "word_form", "phrase", "number", "spelling"] as const;
export type DiaryMistakeKind = (typeof DIARY_MISTAKE_KINDS)[number];

export type DiaryMistake = {
  id: string;
  wrote: string;
  correct: string;
  alsoAccept: string[];
  /** The diary sentence; holds `wrote` word for word ("" when unknown). */
  sentence: string;
  tip: string;
  kind: DiaryMistakeKind;
  diaryDate: string | null;
  seenCount: number;
  streak: number;
  dueAt: string;
  lastAt: string | null;
  masteredAt: string | null;
};

/** Sentences a day (~30 s each). */
export const DIARY_MISTAKE_DAILY_LIMIT = 8;
/** Right this many times in a row = done. */
export const DIARY_MISTAKE_DONE_STREAK = 2;
/** Days between the first right answer and the second. */
const RIGHT_GAP_DAYS = 3;

/** Midnight (Vietnam) `days` after the given moment's day. */
export function appDayStartIso(days: number, now = new Date()): string {
  return new Date(`${addCalendarDaysYmd(appLocalDateYmd(now), days)}T00:00:00+07:00`).toISOString();
}

/** Right → again in 3 days, then done. Wrong → back to the start, tomorrow. */
export function nextDiaryMistakeState(
  streak: number,
  correct: boolean,
  now = new Date(),
): { streak: number; dueAt: string; masteredAt: string | null } {
  if (!correct) return { streak: 0, dueAt: appDayStartIso(1, now), masteredAt: null };
  const next = Math.min(DIARY_MISTAKE_DONE_STREAK, Math.max(0, streak) + 1);
  return {
    streak: next,
    dueAt: appDayStartIso(RIGHT_GAP_DAYS, now),
    masteredAt: next >= DIARY_MISTAKE_DONE_STREAK ? now.toISOString() : null,
  };
}

/** Pairs that count as the same text. Applied after apostrophes are gone. */
const SAME_TEXT: [RegExp, string][] = [
  [/\bcannt\b|\bcannot\b|\bcan not\b/g, "cant"],
  [/\bdonnt\b/g, "dont"],
  [/\b(do|does|did|is|are|was|were|has|have|had|could|would|should) not\b/g, "$1nt"],
  [/\bwill not\b/g, "wont"],
  [/\b(it|that|he|she|there|what)s not\b/g, "$1 isnt"],
  [/\b(you|we|they)re not\b/g, "$1 arent"],
  [/\bi am\b/g, "im"],
  [/\b(it|that|he|she|there|what) is\b/g, "$1s"],
  [/\b(you|we|they) are\b/g, "$1re"],
  [/\b(i|you|we|they) have\b/g, "$1ve"],
  [/\bgoing to\b/g, "gonna"],
  [/\bwant to\b/g, "wanna"],
];

/**
 * Plain form for comparing. Casual typing never counts as a mistake: capitals,
 * apostrophes (dont / don't), "cannt" and punctuation are all ignored.
 */
export function normalizePhrase(text: string): string {
  let s = text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  for (const [re, to] of SAME_TEXT) s = s.replace(re, to);
  return s;
}

/** Where `wrote` sits in the sentence (whole words, any case), or null. */
export function locatePhrase(sentence: string, wrote: string): { start: number; end: number } | null {
  const w = wrote.trim();
  if (!w) return null;
  const body = w
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/['’]/g, "['’]")
    .replace(/\s+/g, "\\s+");
  const m = new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, "iu").exec(sentence);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

const hasWords = (text: string, part: string) => Boolean(part) && ` ${text} `.includes(` ${part} `);

/**
 * Right when it is one of the accepted answers, alone or with some of the
 * words around it: "scares me", "it scares me" and the whole sentence all pass.
 */
export function isDiaryAnswerRight(
  item: Pick<DiaryMistake, "wrote" | "correct" | "alsoAccept" | "sentence">,
  answer: string,
): boolean {
  const typed = normalizePhrase(answer);
  if (!typed) return false;
  const at = locatePhrase(item.sentence, item.wrote);
  return [item.correct, ...item.alsoAccept].some((ok) => {
    const right = normalizePhrase(ok);
    if (!right) return false;
    if (typed === right) return true;
    if (!at || !hasWords(typed, right)) return false;
    const whole = normalizePhrase(`${item.sentence.slice(0, at.start)}${ok}${item.sentence.slice(at.end)}`);
    return hasWords(whole, typed);
  });
}

export function isDiaryMistakeDue(m: DiaryMistake, now = Date.now()): boolean {
  return !m.masteredAt && Date.parse(m.dueAt) <= now;
}

/** Today's order: second round first, then what keeps coming back, then the newest. */
export function compareDueDiaryMistakes(a: DiaryMistake, b: DiaryMistake): number {
  return (
    b.streak - a.streak ||
    b.seenCount - a.seenCount ||
    (b.diaryDate ?? "").localeCompare(a.diaryDate ?? "") ||
    a.id.localeCompare(b.id)
  );
}
