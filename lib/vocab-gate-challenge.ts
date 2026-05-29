export type VocabGateChallenge = {
  wordKey: string;
  flashcardId: string | null;
  word: string;
  definition: string;
  example: string;
  partOfSpeech: string | null;
  ipa: string | null;
  source: string;
};

/** Safe for client components — strips HTML from flashcard definitions. */
export function plainTextFromMaybeHtml(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  if (!/<[a-z][\s\S]*>/i.test(s)) return s;
  return s
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
