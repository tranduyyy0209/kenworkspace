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

/** True when the RTE field is a real user/reading sentence, not a duplicate of dictionary lines. */
export function isDistinctUserExample(
  exampleHtml: string,
  dictionaryExamples: string[],
): boolean {
  const plain = plainTextFromExampleHtml(exampleHtml);
  if (!plain) return false;
  const norm = plain.toLowerCase();
  return !dictionaryExamplesForDisplay(dictionaryExamples).some((ex) => {
    const d = ex.toLowerCase();
    return d === norm || d.includes(norm) || norm.includes(d);
  });
}
