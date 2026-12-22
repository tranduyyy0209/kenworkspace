/** Dictionary examples shown on flashcard “Show meaning” (matches /api/define cap). */
export const FLASHCARD_DICTIONARY_EXAMPLES_MAX = 2;

export function plainTextFromExampleHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dictionaryExamplesForDisplay(examples: string[]): string[] {
  return examples
    .map((e) => e.trim())
    .filter(Boolean)
    .slice(0, FLASHCARD_DICTIONARY_EXAMPLES_MAX);
}
