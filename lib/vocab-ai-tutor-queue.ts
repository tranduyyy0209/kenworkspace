import type { Flashcard } from "@/lib/flashcard-storage";

const QUEUE_SIZE = 10;

/** Pick up to 10 cards for today's AI vocab session (recent first, then shuffle rest). */
export function pickVocabAiSessionCards(cards: Flashcard[]): Flashcard[] {
  if (cards.length === 0) return [];
  const sorted = [...cards].sort((a, b) => {
    const ta = Date.parse(a.createdAt ?? "") || 0;
    const tb = Date.parse(b.createdAt ?? "") || 0;
    return tb - ta;
  });
  if (sorted.length <= QUEUE_SIZE) return sorted;
  const recent = sorted.slice(0, QUEUE_SIZE);
  return recent;
}

export const VOCAB_AI_SESSION_SIZE = QUEUE_SIZE;
