/** When a Check words word comes back (pure: no database). */

export type VocabWordReview = { step: number; failed: boolean; dueAt: number };

const DAY_MS = 86_400_000;
/** Days until a word returns after 1, 2, 3, 4+ right answers in a row. */
const RIGHT_DAYS = [3, 7, 21, 60] as const;
/** A sentence with it went wrong first. */
const WRONG_DAYS = 2;
/** Skipped by hand. */
const SKIP_DAYS = 7;

export type VocabWordResult = "right" | "wrong" | "skip";

/** The word's next state. "wrong" keeps it due: the same word is tried again until it passes. */
export function nextVocabReview(
  prev: VocabWordReview | undefined,
  result: VocabWordResult,
  now: number,
): VocabWordReview {
  const step = prev?.step ?? 0;
  if (result === "wrong") return { step: 0, failed: true, dueAt: now };
  if (prev?.failed) return { step: 0, failed: false, dueAt: now + WRONG_DAYS * DAY_MS };
  if (result === "skip") return { step, failed: false, dueAt: now + SKIP_DAYS * DAY_MS };
  return {
    step: step + 1,
    failed: false,
    dueAt: now + RIGHT_DAYS[Math.min(step, RIGHT_DAYS.length - 1)]! * DAY_MS,
  };
}

/**
 * The word to ask now: the one due the longest, then a new one (in list order,
 * from the user's place in it), then the one due the soonest. Every second word
 * of the day is a new one when there is any, so reviews never block the list.
 */
export function pickVocabWord<T extends { word: string }>(
  queue: T[],
  cursor: number,
  reviews: ReadonlyMap<string, VocabWordReview>,
  keyOf: (word: string) => string,
  now: number,
  /** Words already done today. */
  doneToday: number,
): T | null {
  if (!queue.length) return null;
  let soonest: { item: T; dueAt: number } | null = null;
  let fresh: T | null = null;
  for (let i = 0; i < queue.length; i++) {
    const item = queue[(cursor + i) % queue.length]!;
    const review = reviews.get(keyOf(item.word));
    if (!review) fresh ??= item;
    else if (!soonest || review.dueAt < soonest.dueAt) soonest = { item, dueAt: review.dueAt };
  }
  if (fresh && doneToday % 2 === 1) return fresh;
  if (soonest && soonest.dueAt <= now) return soonest.item;
  return fresh ?? soonest?.item ?? null;
}
