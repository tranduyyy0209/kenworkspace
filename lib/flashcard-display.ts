const POS_SHORT: Record<string, string> = {
  noun: "n.",
  verb: "v.",
  adjective: "adj.",
  adverb: "adv.",
  phrase: "phr.",
  other: "",
};

/** Display heading: `missing out (phr.)` */
export function flashcardHeading(
  word: string,
  partOfSpeech?: string,
): { lemma: string; posLabel: string } {
  const w = word.trim();
  const paren = w.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren) {
    return { lemma: paren[1]!.trim(), posLabel: paren[2]!.trim() };
  }
  const pos = (partOfSpeech ?? "").trim().toLowerCase();
  const short = POS_SHORT[pos] ?? (pos && pos !== "other" ? `${pos}.` : "");
  return { lemma: w, posLabel: short };
}

/** Learner-facing IPA, wrapped in slashes when missing them. */
export function formatFlashcardIpa(ipa?: string | null): string {
  const s = (ipa ?? "").trim();
  if (!s || /^n\/?a$/i.test(s)) return "";
  const inner = s.replace(/^\/+|\/+$/g, "");
  if (!inner) return "";
  return `/${inner}/`;
}

export function flashcardHeadingLine(
  word: string,
  partOfSpeech?: string,
  ipa?: string | null,
): string {
  const { lemma, posLabel } = flashcardHeading(word, partOfSpeech);
  const base = posLabel ? `${lemma} (${posLabel})` : lemma;
  const ipaLabel = formatFlashcardIpa(ipa);
  return ipaLabel ? `${base} ${ipaLabel}` : base;
}
