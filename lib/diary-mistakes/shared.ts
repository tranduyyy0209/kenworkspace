/**
 * Diary mistakes: wrong phrases from the user's own diary (pages and Diary chats), and since 2026-12-27
 * from scored IELTS Writing essays (`source`), retyped in the Mistake log until
 * they are right twice. Types, grading and schedule, shared
 * by the API and the UI.
 */
import { addCalendarDaysYmd, appLocalDateYmd } from "@/lib/app-timezone";

export const DIARY_MISTAKE_KINDS = ["feeling", "verb", "word_form", "phrase", "number", "spelling"] as const;
export type DiaryMistakeKind = (typeof DIARY_MISTAKE_KINDS)[number];

export type DiaryMistake = {
  id: string;
  source: "diary" | "writing";
  wrote: string;
  correct: string;
  alsoAccept: string[];
  /** The sentence it was in; holds `wrote` word for word ("" when unknown). */
  sentence: string;
  /** Shown on request before answering: does not give the answer away ("" when there is none). */
  hint: string;
  /** The rule, shown after answering. */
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
export const WRITING_MISTAKE_DAILY_LIMIT = 5;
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

/** Lower case, no apostrophes or punctuation, single spaces. */
function plainWords(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’‘`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Plain form for comparing. Casual typing never counts as a mistake: capitals,
 * apostrophes (dont / don't), "cannt" and punctuation are all ignored.
 */
export function normalizePhrase(text: string): string {
  let s = plainWords(text);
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
 * Only the words that change were typed: "sleepiness" for "put up with sleepy"
 * → "put up with sleepiness". What is left out must be the start and the end
 * of `wrote`, as they were. All three in plain form.
 */
function isChangedPart(wrote: string, right: string, typed: string): boolean {
  // Already in the wrong phrase: it does not show the fix.
  if (hasWords(wrote, typed)) return false;
  const w = wrote.split(" ");
  const r = right.split(" ");
  const n = typed.split(" ").length;
  for (let i = 0; i + n <= r.length; i++) {
    const after = r.length - i - n;
    if (
      i + after <= w.length &&
      r.slice(i, i + n).join(" ") === typed &&
      r.slice(0, i).join(" ") === w.slice(0, i).join(" ") &&
      r.slice(i + n).join(" ") === w.slice(w.length - after).join(" ")
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Right when it is one of the accepted answers, alone, with some of the words
 * around it ("scares me", "it scares me", the whole sentence), or cut down to
 * the words that change.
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
    if (typed === right || isChangedPart(normalizePhrase(item.wrote), right, typed)) return true;
    if (!at || !hasWords(typed, right)) return false;
    const whole = normalizePhrase(`${item.sentence.slice(0, at.start)}${ok}${item.sentence.slice(at.end)}`);
    return hasWords(whole, typed);
  });
}

/** The words of `correct`, each with whether it is new (not already in `wrote`). */
function markNewWords(wrote: string, correct: string): { word: string; isNew: boolean }[] {
  const left = plainWords(wrote).split(" ");
  return correct
    .trim()
    .split(/\s+/)
    .map((word) => {
      const at = left.indexOf(plainWords(word));
      if (at >= 0) left.splice(at, 1);
      return { word, isNew: at < 0 };
    });
}

/** The answer with only the first letter of what changes: "take advantage o_ m_ time". */
export function firstLetters(wrote: string, correct: string): string {
  const words = markNewWords(wrote, correct);
  // Only words to take out or move: showing the rest would be the answer itself.
  const maskAll = !words.some((w) => w.isNew);
  return words
    .map(({ word, isNew }) => {
      if (!isNew && !maskAll) return word;
      let first = true;
      return word.replace(/[\p{L}\p{N}]/gu, (c) => {
        if (!first) return "_";
        first = false;
        return c;
      });
    })
    .join(" ");
}

/** Short words that give a phrase away. Others (to, so, do…) are Vietnamese words too. */
const TELLING_SHORT_WORDS = new Set(["of", "at", "in", "on"]);

/** True when the hint already says a word the learner has to find. */
export function hintGivesAnswer(hint: string, wrote: string, correct: string): boolean {
  const said = new Set(plainWords(hint).split(" "));
  return markNewWords(wrote, correct).some(({ word, isNew }) => {
    const w = plainWords(word);
    return isNew && (w.length > 2 || TELLING_SHORT_WORDS.has(w)) && said.has(w);
  });
}

export function isDiaryMistakeDue(m: DiaryMistake, now = Date.now()): boolean {
  return !m.masteredAt && Date.parse(m.dueAt) <= now;
}

/**
 * What is due, in today's order: the ones never practised, the latest diary day first; then the
 * ones not seen for longest, so nothing comes back day after day.
 */
export function orderDueDiaryMistakes(items: DiaryMistake[], now = Date.now()): DiaryMistake[] {
  return items
    .filter((m) => isDiaryMistakeDue(m, now))
    .sort(
      (a, b) =>
        Number(Boolean(a.lastAt)) - Number(Boolean(b.lastAt)) ||
        (a.lastAt ?? "").localeCompare(b.lastAt ?? "") ||
        (b.diaryDate ?? "").localeCompare(a.diaryDate ?? "") ||
        b.seenCount - a.seenCount ||
        a.id.localeCompare(b.id),
    );
}
