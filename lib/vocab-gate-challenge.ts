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

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

/** Safe for client + server — strips RTE HTML from flashcard fields. */
export function plainTextFromMaybeHtml(raw: string): string {
  let s = raw.trim();
  if (!s) return "";

  s = decodeHtmlEntities(s);

  return s
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/<\/?[a-z][a-z0-9]*\b[^<>]*/gi, " ")
    .replace(/<[^>]*$/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
