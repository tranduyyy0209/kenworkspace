/** Normalize IPA from API / user input for DB storage. */
export function normalizeFlashcardIpa(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || /^n\/?a$/i.test(s)) return null;
  return s.slice(0, 80);
}
