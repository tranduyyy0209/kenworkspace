import type { FlashcardWithSetName } from "@/lib/flashcard-storage";

export const FLASHCARD_ALL_PAGE_SIZE = 20;

function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function filterFlashcardsForSearch(
  cards: FlashcardWithSetName[],
  query: string,
): FlashcardWithSetName[] {
  const q = query.trim().toLowerCase();
  if (!q) return cards;
  return cards.filter((c) => {
    const haystack = [
      c.word,
      plainText(c.definition),
      c.setName,
      c.ipa ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function sortFlashcardsByWord(
  cards: FlashcardWithSetName[],
): FlashcardWithSetName[] {
  return [...cards].sort((a, b) =>
    a.word.localeCompare(b.word, undefined, { sensitivity: "base" }),
  );
}
