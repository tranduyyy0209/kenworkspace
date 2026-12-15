import type { Flashcard } from "@/lib/flashcard-storage";
import { VOCAB_PRACTICE_DAILY_TARGET } from "@/lib/vocab-practice-daily";

export type FlashcardWithSet = Flashcard & { setName: string };

export type PracticeSlotKind = "quiz" | "write";

export type PracticeSlot<T extends Flashcard = Flashcard> = {
  kind: PracticeSlotKind;
  card: T;
};

/** Target MC quiz steps per practice round. */
export const PRACTICE_QUIZ_COUNT = 6;

/** Target write-your-own-sentence steps per round. */
export const PRACTICE_WRITE_COUNT = 4;

/** Target total when the library is large enough. */
export const PRACTICE_SESSION_TOTAL =
  PRACTICE_QUIZ_COUNT + PRACTICE_WRITE_COUNT;

/** @deprecated Use {@link PRACTICE_SESSION_TOTAL}. */
export const PRACTICE_SESSION_WORD_COUNT = PRACTICE_SESSION_TOTAL;

/** Completed slots (cards) needed to mark the daily vocab practice task done. */
export const PRACTICE_DAILY_MIN_ANSWERED = VOCAB_PRACTICE_DAILY_TARGET;

/** Cards already drawn in the current pass through the library (localStorage, survives restarts). */
const DRAWN_IDS_KEY = "flashcard_practice_drawn_ids_v2";

/** Minimum active cards before we restrict practice to the active queue only. */
const MIN_ACTIVE_POOL_FOR_QUEUE = 10;

export type PracticeSessionPlan<T extends Flashcard = Flashcard> = {
  slots: PracticeSlot<T>[];
  stepCount: number;
  quizSteps: number;
  writeSteps: number;
  /** Min slots to finish for daily task (≤ stepCount). */
  dailyMinSteps: number;
};

/** Cards eligible for random practice (active queue, or all if none active). */
export function getPracticeEligibleCards<T extends Flashcard>(
  cards: T[],
): T[] {
  const active = cards.filter((c) => c.isActive);
  return active.length > 0 ? active : cards;
}

/**
 * Pool for drawing practice words: prefer active queue, but use the full
 * library when too few cards are active (avoids repeating the same 3–5 words).
 */
export function practiceSelectionPool<T extends Flashcard>(cards: T[]): T[] {
  const active = cards.filter((c) => c.isActive);
  if (active.length >= MIN_ACTIVE_POOL_FOR_QUEUE) return active;
  return cards.length > 0 ? cards : active;
}

/** Cap distractor pool so quiz prep stays fast with large libraries. */
export function capPracticeDistractorPool<T extends Flashcard>(
  cards: T[],
  max = 48,
): T[] {
  if (cards.length <= max) return cards;
  return practiceSelectionPool(cards).slice(0, max);
}

function shuffleCopy<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function readDrawnIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(DRAWN_IDS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((x): x is string => typeof x === "string" && x.length > 0)
        : [],
    );
  } catch {
    return new Set();
  }
}

function writeDrawnIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DRAWN_IDS_KEY, JSON.stringify([...ids]));
  } catch {
    /* quota / private mode */
  }
}

/** Marks cards as drawn (also done when a round is built). Kept for callers. */
export function rememberPracticeRoundCardIds(cardIds: string[]): void {
  const drawn = readDrawnIds();
  for (const id of cardIds) if (id) drawn.add(id);
  writeDrawnIds(drawn);
}

/**
 * Up to `maxCount` distinct cards; never duplicates within the returned list.
 * Prefers words not used in the previous completed hub round.
 */
/** Draw up to a round of distinct words; use full library when large enough. */
function practiceSessionDrawPool<T extends Flashcard>(cards: T[]): T[] {
  if (cards.length >= PRACTICE_SESSION_TOTAL) return cards;
  return practiceSelectionPool(cards);
}

/** Max steps in one round (hub copy); actual round uses {@link buildPracticeSession}. */
export function plannedPracticeRoundSteps(librarySize: number): number {
  return Math.min(PRACTICE_SESSION_TOTAL, Math.max(0, librarySize));
}

function pickDistinctCards<T extends Flashcard>(
  cards: T[],
  maxCount: number,
): T[] {
  if (cards.length === 0 || maxCount <= 0) return [];

  const pool = practiceSessionDrawPool(cards);
  if (pool.length === 0) return [];

  const target = Math.min(maxCount, pool.length);
  // Walk through the whole library: a drawn card is not drawn again until
  // every card has had its turn, then a new pass starts.
  const poolIds = new Set(pool.map((c) => c.id));
  let drawn = new Set([...readDrawnIds()].filter((id) => poolIds.has(id)));
  const picked: T[] = [];
  const pickedIds = new Set<string>();
  const take = (list: T[]) => {
    for (const card of shuffleCopy(list)) {
      if (picked.length >= target) break;
      if (pickedIds.has(card.id)) continue;
      pickedIds.add(card.id);
      picked.push(card);
    }
  };
  take(pool.filter((c) => !drawn.has(c.id)));
  if (picked.length < target) {
    // Pass finished: start over, without repeating this round's cards.
    drawn = new Set();
    take(pool);
  }
  for (const id of pickedIds) drawn.add(id);
  writeDrawnIds(drawn);
  return picked;
}

/**
 * @deprecated Use {@link buildPracticeSession}. Kept for callers that only need quiz words.
 */
export function buildRandomPracticeSession(
  cards: FlashcardWithSet[],
): FlashcardWithSet[] {
  return pickDistinctCards(cards, PRACTICE_QUIZ_COUNT);
}

/**
 * One round: unique words only — split quiz / write (no overlap). Step count
 * scales down when the library is smaller than {@link PRACTICE_SESSION_TOTAL}.
 */
export function buildPracticeSession(
  cards: FlashcardWithSet[],
): PracticeSessionPlan<FlashcardWithSet> {
  const unique = pickDistinctCards(cards, PRACTICE_SESSION_TOTAL);
  const stepCount = unique.length;
  // Full round: 6 quiz + 4 write. Small library: about half each.
  const quizSteps = Math.min(
    PRACTICE_QUIZ_COUNT,
    stepCount,
    Math.max(Math.ceil(stepCount / 2), stepCount - PRACTICE_WRITE_COUNT),
  );
  const writeSteps = Math.min(
    PRACTICE_WRITE_COUNT,
    Math.max(0, stepCount - quizSteps),
  );
  const quizCards = unique.slice(0, quizSteps);
  const writeCards = unique.slice(quizSteps, quizSteps + writeSteps);
  const slots: PracticeSlot<FlashcardWithSet>[] = [
    ...quizCards.map((card) => ({ kind: "quiz" as const, card })),
    ...writeCards.map((card) => ({ kind: "write" as const, card })),
  ];
  return {
    slots,
    stepCount: slots.length,
    quizSteps,
    writeSteps,
    dailyMinSteps: Math.min(PRACTICE_DAILY_MIN_ANSWERED, slots.length),
  };
}

export function qualifiesForDailyPracticeTask(
  _correctCount: number,
  completedSlots: number,
  sessionSize: number,
): boolean {
  if (sessionSize === 0) return false;
  const minCompleted = Math.min(PRACTICE_DAILY_MIN_ANSWERED, sessionSize);
  return completedSlots >= minCompleted;
}
