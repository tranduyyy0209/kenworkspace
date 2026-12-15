/** AI review of the vocabulary library: fix broken cards, suggest removing low-value ones. */

export type FlashcardReviewAction = "fix" | "delete";

export type FlashcardReviewSuggestion = {
  cardId: string;
  action: FlashcardReviewAction;
  /** Current values, for the before → after view. */
  current: { word: string; partOfSpeech: string; definition: string; example: string };
  /** Only the fields that change (fix only). */
  word?: string;
  partOfSpeech?: string;
  definition?: string;
  example?: string;
  reason: string;
};

export type FlashcardReviewApplyItem = Pick<
  FlashcardReviewSuggestion,
  "cardId" | "action" | "word" | "partOfSpeech" | "definition" | "example"
>;

export const FLASHCARD_REVIEW_POS = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "preposition",
  "conjunction",
  "phrase",
  "other",
] as const;

export function htmlToPlain(html: string): string {
  return html
    .replace(/<\/p>\s*<p[^>]*>/gi, " ")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function plainToExampleHtml(text: string): string {
  const esc = text
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<p>${esc}</p>`;
}

/** "favoured (adj.)" → "favoured" */
export function reviewHeadwordLemma(word: string): string {
  return word.replace(/\s*\([^)]*\)\s*$/, "").trim();
}
