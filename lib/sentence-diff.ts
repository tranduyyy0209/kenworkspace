export type DiffWord = { text: string; changed: boolean };

/** Same word apart from capitals and punctuation. */
const plain = (w: string) =>
  w
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

const split = (s: string) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Two versions of a sentence, word by word, with the words that differ marked.
 * Capitals and punctuation do not count as a change.
 */
export function diffSentences(before: string, after: string): { before: DiffWord[]; after: DiffWord[] } {
  const a = split(before);
  const b = split(after);
  // Longest common run of words, from the end.
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      len[i][j] = plain(a[i]) === plain(b[j]) ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
    }
  }
  const outA = a.map((text) => ({ text, changed: true }));
  const outB = b.map((text) => ({ text, changed: true }));
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (plain(a[i]) === plain(b[j])) {
      outA[i++].changed = false;
      outB[j++].changed = false;
    } else if (len[i + 1][j] >= len[i][j + 1]) i++;
    else j++;
  }
  return { before: outA, after: outB };
}
