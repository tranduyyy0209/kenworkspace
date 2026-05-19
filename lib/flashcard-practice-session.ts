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

export function buildRandomPracticeSession(
  cards: FlashcardWithSet[],
): FlashcardWithSet[] {
  const eligible = getPracticeEligibleCards(cards);
  if (eligible.length === 0) return [];
  const copy = [...eligible];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy.slice(0, PRACTICE_SESSION_WORD_COUNT);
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
