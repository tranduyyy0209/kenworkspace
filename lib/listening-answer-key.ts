import type { ListeningAnswer } from "./listening-data";

// Pure helpers split out of listening-answer-store.ts (which statically imports
// every test's evidence) so client code can use them cheaply.

export function listeningTestKey(setId: string, testId: string): string {
  return `${setId}|${testId}`;
}

/** Split Engnovate slash variants: "verandas / verandahs" → ["verandas", "verandahs"]. */
export function parseEngnovateListeningCorrectAnswer(raw: string): ListeningAnswer {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const parts = trimmed.split(" / ").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1) return parts;
  return trimmed;
}
