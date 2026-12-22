/**
 * Spaced schedules for the mistake log.
 *
 * Redo (re-answer the wrong question): right → next stage; stage 0 → 1 day,
 * 1 → 7 days, 2 → 30 days, and right at stage 3 means done. Wrong → back to
 * stage 0, shown again tomorrow.
 *
 * Paraphrase cards (Leitner): "Nhớ" moves the card up one box, "Quên" sends it
 * back to box 0 and shows it again tomorrow.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days until the next redo after answering right at each stage (index = stage before). */
export const REDO_INTERVAL_DAYS = [1, 7, 30] as const;
export const REDO_DONE_STAGE = 3;

/** Days until the card is shown again after "Nhớ" from box b (index = new box). */
export const CARD_INTERVAL_DAYS = [1, 1, 3, 7, 16, 35] as const;
export const CARD_MAX_BOX = 5;

/** How many redo questions / cards one daily session offers. */
/**
 * About 7 minutes each, so the three Today tiles weigh the same, at the pace
 * measured on 2026-12-22: a card ~45 s (10 ≈ 7–8 min), a spelt word ~35 s
 * (12 ≈ 7 min), a redo question with its audio ~1.5 min (5 ≈ 7–8 min).
 */
export const REDO_DAILY_LIMIT = 5;
export const CARD_DAILY_LIMIT = 10;

/** Start of the user's local "tomorrow" is not known on the server, so a day is 20h:
 *  something reviewed in the evening is due again the next evening, not 24h later. */
const SOFT_DAY_MS = 20 * 60 * 60 * 1000;

function daysFromNow(days: number, now: number): string {
  return new Date(now + (days === 0 ? 0 : (days - 1) * DAY_MS + SOFT_DAY_MS)).toISOString();
}

export function nextRedoState(
  stage: number,
  correct: boolean,
  now = Date.now(),
): { stage: number; dueAt: string | null } {
  if (!correct) return { stage: 0, dueAt: daysFromNow(1, now) };
  const next = Math.min(REDO_DONE_STAGE, Math.max(0, stage) + 1);
  if (next >= REDO_DONE_STAGE) return { stage: REDO_DONE_STAGE, dueAt: null };
  return { stage: next, dueAt: daysFromNow(REDO_INTERVAL_DAYS[next], now) };
}

export function nextCardState(
  box: number,
  remembered: boolean,
  now = Date.now(),
): { box: number; dueAt: string } {
  if (!remembered) return { box: 0, dueAt: daysFromNow(1, now) };
  const next = Math.min(CARD_MAX_BOX, Math.max(0, box) + 1);
  return { box: next, dueAt: daysFromNow(CARD_INTERVAL_DAYS[next], now) };
}

export function isDue(dueAt: string | null, now = Date.now()): boolean {
  if (!dueAt) return false;
  const t = Date.parse(dueAt);
  return Number.isFinite(t) && t <= now;
}

export type DueIn = { kind: "today" } | { kind: "tomorrow" } | { kind: "days"; days: number };

/** How far away dueAt is, in whole days (the UI turns it into words). */
export function dueInDays(dueAt: string | null, now = Date.now()): DueIn {
  const t = dueAt ? Date.parse(dueAt) : NaN;
  if (!Number.isFinite(t) || t <= now) return { kind: "today" };
  const days = Math.ceil((t - now) / DAY_MS);
  if (days <= 1) return { kind: "tomorrow" };
  return { kind: "days", days };
}
