import type { Flashcard } from "@/lib/flashcard-storage";
import type { AiOrderQuestion } from "@/lib/flashcard-quiz-ai";
import { buildGapQuestion } from "@/lib/flashcard-quiz";

const MIN_TOKENS = 4;
const MAX_TOKENS = 14;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function tokenizeSentence(sentence: string): string[] {
  return sentence
    .replace(/\s+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

export function normalizeOrderPhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(/[''']/g, "'")
    .replace(/[^a-z0-9'\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Example sentence with the target word in place (same source as gap fill). */
export function exampleSentenceForOrder(card: Flashcard): string | null {
  const gap = buildGapQuestion(card);
  if (!gap) return null;
  return `${gap.before}${gap.answer}${gap.after}`.replace(/\s+/g, " ").trim();
}

/**
 * Rebuild the card's example sentence word-by-word (no random words from other cards).
 */
export function buildOrderQuestion(
  card: Flashcard,
  _pool: Flashcard[],
): AiOrderQuestion | null {
  const sentence = exampleSentenceForOrder(card);
  if (!sentence || sentence.length < 12) return null;

  const correctTokens = tokenizeSentence(sentence);
  if (correctTokens.length < MIN_TOKENS || correctTokens.length > MAX_TOKENS) {
    return null;
  }

  const phrase = correctTokens.join(" ");
  return {
    type: "order",
    prompt:
      "Put the words in the correct order to rebuild the example sentence (tap each word).",
    phrase,
    bank: shuffle(correctTokens),
    correctTokens,
  };
}

/** True when the order task repeats the card's stored example verbatim. */
export function orderCopiesCardExample(
  card: Flashcard,
  order: { phrase: string },
): boolean {
  const reference = exampleSentenceForOrder(card);
  if (!reference) return false;
  return (
    normalizeOrderPhrase(order.phrase) === normalizeOrderPhrase(reference)
  );
}

export function orderAnswerMatches(
  picked: string[],
  correctTokens: string[],
): boolean {
  if (picked.length !== correctTokens.length) return false;
  return picked.every(
    (t, i) => t.toLowerCase() === correctTokens[i]!.toLowerCase(),
  );
}
