import type { Flashcard } from "@/lib/flashcard-storage";

export type FlashcardWithSet = Flashcard & { setName: string };

/** Words per practice round (daily task + Practice hub). */
export const PRACTICE_SESSION_WORD_COUNT = 10;

/** Minimum answered cards (right or wrong) to count toward daily practice task. */
export const PRACTICE_DAILY_MIN_ANSWERED = 3;

/** Cards eligible for random practice (active queue, or all if none active). */
export function getPracticeEligibleCards<T extends Flashcard>(
  cards: T[],
): T[] {
  const active = cards.filter((c) => c.isActive);
  return active.length > 0 ? active : cards;
}

function shuffleCopy<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

/**
 * Up to {@link PRACTICE_SESSION_WORD_COUNT} questions per round.
 * Repeats words if the library is smaller; pulls inactive cards if the active queue is short.
 */
export function buildRandomPracticeSession(
  cards: FlashcardWithSet[],
): FlashcardWithSet[] {
  if (cards.length === 0) return [];

  let pool = [...getPracticeEligibleCards(cards)];
  if (pool.length === 0) pool = [...cards];
  if (pool.length === 0) return [];

  if (pool.length < PRACTICE_SESSION_WORD_COUNT && cards.length > pool.length) {
    const seen = new Set(pool.map((c) => c.id));
    const extras = shuffleCopy(cards.filter((c) => !seen.has(c.id)));
    pool = [...pool, ...extras];
  }

  const target = PRACTICE_SESSION_WORD_COUNT;
  const session: FlashcardWithSet[] = [];
  let deck = shuffleCopy(pool);
  let idx = 0;

  while (session.length < target) {
    if (idx >= deck.length) {
      deck = shuffleCopy(pool);
      idx = 0;
    }
    session.push(deck[idx]!);
    idx += 1;
  }

  return session;
}

export type PracticeSessionHintKey =
  | "flashcardPracticeHintEmpty"
  | "flashcardPracticeHintSample"
  | "flashcardPracticeHintFull";

export function practiceSessionHintKey(
  eligibleTotal: number,
  sessionSize: number,
): PracticeSessionHintKey {
  if (eligibleTotal === 0) return "flashcardPracticeHintEmpty";
  if (sessionSize < eligibleTotal) return "flashcardPracticeHintSample";
  return "flashcardPracticeHintFull";
}

export function qualifiesForDailyPracticeTask(
  correctCount: number,
  answeredCount: number,
  sessionSize: number,
): boolean {
  if (sessionSize === 0) return false;
  if (correctCount >= 1) return true;
  const minAnswered = Math.min(PRACTICE_DAILY_MIN_ANSWERED, sessionSize);
  return answeredCount >= minAnswered;
}
