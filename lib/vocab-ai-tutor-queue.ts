import type { Flashcard } from "@/lib/flashcard-storage";
import { cardLemma } from "@/lib/flashcard-quiz";

const QUEUE_SIZE = 10;

function sessionLemmaKey(card: Flashcard): string {
  const lemma = cardLemma(card).trim() || card.word.trim();
  return lemma.toLowerCase();
}

/** Pick up to 10 cards for today's AI vocab session (recent first, one card per lemma). */
export function pickVocabAiSessionCards(cards: Flashcard[]): Flashcard[] {
  if (cards.length === 0) return [];
  const sorted = [...cards].sort((a, b) => {
    const ta = Date.parse(a.createdAt ?? "") || 0;
    const tb = Date.parse(b.createdAt ?? "") || 0;
    return tb - ta;
  });
  const seen = new Set<string>();
  const unique: Flashcard[] = [];
  for (const card of sorted) {
    const key = sessionLemmaKey(card);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(card);
    if (unique.length >= QUEUE_SIZE) break;
  }
  return unique;
}

export const VOCAB_AI_SESSION_SIZE = QUEUE_SIZE;
