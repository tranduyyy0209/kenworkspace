/** Normalize learner / model sentences before comparing suggestion apply. */
export function normalizeSentenceForCompare(s: string): string {
  return s
    .trim()
    .replace(/^[\s"'""''`]+|[\s"'""''`]+$/g, "")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function sentencesMatchForSuggestion(a: string, b: string): boolean {
  const left = a.trim();
  const right = b.trim();
  if (!left || !right) return false;
  return normalizeSentenceForCompare(left) === normalizeSentenceForCompare(right);
}
