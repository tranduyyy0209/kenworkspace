const POS_SHORT: Record<string, string> = {
  noun: "n.",
  verb: "v.",
  adjective: "adj.",
  adverb: "adv.",
  phrase: "phr.",
  other: "",
};

/** Strip learner gloss suffixes like `Whereas(conj) = While` → `Whereas(conj)`. */
export function flashcardWordWithoutGloss(word: string): string {
  const w = word.trim();
  const eq = w.indexOf("=");
  if (eq >= 0) return w.slice(0, eq).trim();
  return w;
}

/** Word only for inside example sentences (no POS, no `= gloss`). */
export function flashcardSurfaceLemma(
  word: string,
  partOfSpeech?: string,
): string {
  return flashcardHeading(flashcardWordWithoutGloss(word), partOfSpeech).lemma;
}

/** Label above drills: `whereas (conj.)` — not the full `word = definition` line. */
export function flashcardQuizWordLabel(
  word: string,
  partOfSpeech?: string,
): string {
  const raw = flashcardWordWithoutGloss(word);
  const { lemma, posLabel } = flashcardHeading(raw, partOfSpeech);
  return posLabel ? `${lemma} (${posLabel})` : lemma;
}

/** Display heading: `missing out (phr.)` */
export function flashcardHeading(
  word: string,
  partOfSpeech?: string,
): { lemma: string; posLabel: string } {
  const w = flashcardWordWithoutGloss(word);
  const paren = w.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (paren) {
    return { lemma: paren[1]!.trim(), posLabel: paren[2]!.trim() };
  }
  const pos = (partOfSpeech ?? "").trim().toLowerCase();
  const short = POS_SHORT[pos] ?? (pos && pos !== "other" ? `${pos}.` : "");
  return { lemma: w, posLabel: short };
}

/** Learner-facing IPA, wrapped in slashes when missing them. */
/** MC option text: no IPA, no slash phonetics. */
export function sanitizeMcOptionLabel(label: string): string {
  return label
    .trim()
    .replace(/\s*\/[^/\s][^/]*\/\s*/g, " ")
    .replace(/\s*[''']\/[^/]+\/[''']?\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatFlashcardIpa(ipa?: string | null): string {
  const s = (ipa ?? "").trim();
  if (!s || /^n\/?a$/i.test(s)) return "";
  const inner = s.replace(/^\/+|\/+$/g, "");
  if (!inner) return "";
  return `/${inner}/`;
}

/** Inside parentheses: `adj. - /noʊn/` or pos-only / ipa-only. */
export function flashcardHeadingParenthetical(
  posLabel: string,
  ipa?: string | null,
): string {
  const pos = posLabel.trim();
  const ipaLabel = formatFlashcardIpa(ipa);
  if (pos && ipaLabel) return `${pos} - ${ipaLabel}`;
  if (pos) return pos;
  if (ipaLabel) return ipaLabel;
  return "";
}

/** Display heading: `known (adj. - /noʊn/)` */
export function flashcardHeadingLine(
  word: string,
  partOfSpeech?: string,
  ipa?: string | null,
): string {
  const { lemma, posLabel } = flashcardHeading(word, partOfSpeech);
  const inner = flashcardHeadingParenthetical(posLabel, ipa);
  return inner ? `${lemma} (${inner})` : lemma;
}
