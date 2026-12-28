/**
 * Speaking mistakes: wrong phrases from scored IELTS Speaking answers, said again out loud every
 * day until they are right twice. Schedule and text matching are those of the diary mistakes.
 */
import { addCalendarDaysYmd, appLocalDateYmd } from "@/lib/app-timezone";
import { locatePhrase, normalizePhrase } from "@/lib/diary-mistakes/shared";

export type SpeakingMistake = {
  id: string;
  wrote: string;
  correct: string;
  alsoAccept: string[];
  /** What was said; holds `wrote` word for word. */
  sentence: string;
  hint: string;
  tip: string;
  questionText: string;
  seenCount: number;
  streak: number;
  dueAt: string;
  lastAt: string | null;
  masteredAt: string | null;
  createdAt: string;
};

export const NEW_PER_PART = 3;
const NEW_PER_DAY = 5;
/** ~20 s each. */
export const SPEAKING_REDO_DAILY_LIMIT = 5;
/** With this many still to learn, a day only adds its worst mistake: the list never piles up. */
const OPEN_LIMIT = 14;

/** How many new mistakes may still be added today. `open`: still to learn before today. */
export function newMistakeRoom(open: number, addedToday: number): number {
  return Math.max(0, Math.min(NEW_PER_DAY, Math.max(1, OPEN_LIMIT - open)) - addedToday);
}

/** On a day with fewer due, the next ones come early. */
const DAILY_MINIMUM = 3;

/** Today's share: `queue` is what is left to say, in order. */
export function speakingRedoShare(
  items: SpeakingMistake[],
  now = Date.now(),
): { queue: SpeakingMistake[]; done: number; target: number } {
  const today = appLocalDateYmd(new Date(now));
  const isToday = (iso: string | null) => iso != null && appLocalDateYmd(new Date(iso)) === today;
  const done = items.filter((m) => isToday(m.lastAt)).length;
  // Never two days in a row: said yesterday = remembered, not learnt.
  const yesterday = addCalendarDaysYmd(today, -1);
  const open = items.filter(
    (m) => !m.masteredAt && (!m.lastAt || appLocalDateYmd(new Date(m.lastAt)) < yesterday),
  );
  const isDue = (m: SpeakingMistake) => Date.parse(m.dueAt) <= now;
  // The ones not said yet, the latest day first; then the ones not said for longest.
  const day = (m: SpeakingMistake) => appLocalDateYmd(new Date(m.createdAt));
  const due = open
    .filter(isDue)
    .sort(
      (a, b) =>
        Number(Boolean(a.lastAt)) - Number(Boolean(b.lastAt)) ||
        (a.lastAt ?? "").localeCompare(b.lastAt ?? "") ||
        day(b).localeCompare(day(a)) ||
        b.seenCount - a.seenCount ||
        a.dueAt.localeCompare(b.dueAt),
    );
  // Never on the day it was said: that is only repeating the answer just read.
  const early = open
    .filter((m) => !isDue(m) && !isToday(m.createdAt))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const queue = [
    ...due.slice(0, Math.max(0, SPEAKING_REDO_DAILY_LIMIT - done)),
    ...early.slice(0, Math.max(0, DAILY_MINIMUM - done - due.length)),
  ];
  return { queue, done, target: done + queue.length };
}

/** The sentence with the mistake put right. */
export function fixedSentence(m: Pick<SpeakingMistake, "sentence" | "wrote" | "correct">): string {
  const at = locatePhrase(m.sentence, m.wrote);
  return at ? m.sentence.slice(0, at.start) + m.correct + m.sentence.slice(at.end) : m.correct;
}

/**
 * Whether the transcript has the part being fixed at all, right or nearly ("go" for "going"):
 * only then can the recording be asked which version was said. Without this, a sentence that
 * leaves the part out would still be matched to one of the two.
 */
export function triesTheFix(m: Pick<SpeakingMistake, "correct" | "alsoAccept">, heard: string): boolean {
  const said = normalizePhrase(heard).split(" ").filter(Boolean);
  const close = (a: string, b: string) =>
    a === b || (Math.min(a.length, b.length) >= 2 && (a.startsWith(b) || b.startsWith(a)));
  return [m.correct, ...m.alsoAccept].some((version) => {
    const words = normalizePhrase(version).split(" ").filter(Boolean);
    const found = words.filter((w) => said.some((x) => close(w, x)));
    const main = words.filter((w) => w.length >= 4);
    return found.length * 2 >= words.length && (!main.length || main.some((w) => found.includes(w)));
  });
}

/** A known right version was said and the wrong one was not: no need to ask the AI. */
export function saysKnownFix(
  m: Pick<SpeakingMistake, "wrote" | "correct" | "alsoAccept">,
  heard: string,
): boolean {
  const said = ` ${normalizePhrase(heard)} `;
  if (said.includes(` ${normalizePhrase(m.wrote)} `)) return false;
  // One or two words ("a guitar") prove too little.
  return [m.correct, ...m.alsoAccept].some((ok) => {
    const right = normalizePhrase(ok);
    return right.split(" ").length >= 3 && said.includes(` ${right} `);
  });
}
