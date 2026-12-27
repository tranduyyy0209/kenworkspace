/**
 * What stands around the evidence in a passage / transcript. Evidence is often only part of a
 * sentence: `lead` and `tail` are the rest of that sentence, `before` and `after` other sentences.
 */
export type SentenceContext = { before: string; lead: string; tail: string; after: string };

const countWords = (s: string) => s.split(/\s+/).filter(Boolean).length;

function sentencesOf(text: string): string[] {
  return text
    .split(/\n+/)
    // "C. Today, only 11…": the paragraph's letter is not part of the text.
    .map((line) => line.replace(/^\s*[A-Z][.)]\s+(?=["'“‘(]*[A-Z0-9])/, ""))
    .flatMap((line) => line.split(/(?<=[.!?…]["'”’)]*)\s+(?=["'“‘(]*[A-Z0-9])/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => /[a-z0-9]/i.test(s));
}

/** Whole sentences until there are `enough` words; stops before going over `max`. */
function take(sentences: string[], enough: number, max: number): string[] {
  const out: string[] = [];
  let n = 0;
  for (const s of sentences) {
    const w = countWords(s);
    if (n >= enough || n + w > max) break;
    out.push(s);
    n += w;
  }
  return out;
}

/**
 * Null when the sentence is not in the text word for word. With `sameParagraph`, nothing is taken
 * from the paragraphs (split by blank lines) before and after the evidence's own.
 */
export function sentenceContext(
  text: string,
  evidence: string,
  opts: { sameParagraph?: boolean } = {},
): SentenceContext | null {
  const flat = (s: string) => s.replace(/’/g, "'").replace(/\s+/g, " ").trim();
  const full = flat(text);
  const at = full.indexOf(flat(evidence));
  if (!evidence.trim() || at < 0) return null;
  if (opts.sameParagraph) {
    const own = text.split(/\n\s*\n/).find((p) => flat(p).includes(flat(evidence)));
    if (own && flat(own) !== full) return sentenceContext(own, evidence);
  }
  const end = at + flat(evidence).length;

  // Sentences of the text, by where they stand in `full`: those before and after the evidence.
  const before: string[] = [];
  const after: string[] = [];
  let lead = "";
  let tail = "";
  let pos = 0;
  for (const s of sentencesOf(text)) {
    const start = full.indexOf(flat(s), pos);
    if (start < 0) continue;
    pos = start + flat(s).length;
    if (pos <= at) before.push(s);
    else if (start >= end) after.push(s);
    // Evidence that is only part of a sentence: keep the rest of that sentence too.
    else {
      if (start < at) lead = full.slice(start, at).trim();
      if (pos > end) tail = full.slice(end, pos).trim();
    }
  }
  return {
    before: take(before.reverse(), 25 - countWords(lead), 60 - countWords(lead)).reverse().join(" "),
    lead,
    tail,
    after: take(after, 8 - countWords(tail), 35 - countWords(tail)).join(" "),
  };
}
