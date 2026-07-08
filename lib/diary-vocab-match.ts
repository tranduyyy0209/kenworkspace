/** Loose, local (no AI) check for whether a suggested collocation shows up in the diary text yet. */

const PLACEHOLDER_WORDS = new Set([
  "someone",
  "something",
  "somebody",
  "somewhere",
  "one's",
  "one",
  "your",
  "my",
  "her",
  "him",
  "them",
  "it",
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildVocabRegex(phrase: string): RegExp | null {
  const words = phrase
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z']/g, ""))
    .filter((w) => w && !PLACEHOLDER_WORDS.has(w));
  if (words.length === 0) return null;
  // Each content word matches with any suffix (miss -> missing/missed), words may have
  // a few tokens between them so mild conjugation/word order drift still counts.
  const parts = words.map((w) => `\\b${escapeRegExp(w)}\\w*\\b`);
  return new RegExp(parts.join("[\\w\\s,'-]{0,25}?"), "i");
}

export function isVocabPhraseUsed(text: string, phrase: string): boolean {
  const regex = buildVocabRegex(phrase);
  if (!regex) return false;
  return regex.test(text);
}

export function getUsedVocab(text: string, vocab: string[]): Set<string> {
  const used = new Set<string>();
  for (const phrase of vocab) {
    if (isVocabPhraseUsed(text, phrase)) used.add(phrase);
  }
  return used;
}
