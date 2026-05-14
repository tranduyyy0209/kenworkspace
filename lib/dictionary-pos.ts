import type { PartOfSpeech } from "@/lib/types";

/** Map `/api/define` sense codes to `flashcard_cards.part_of_speech` values. */
export function dictionaryPosToFlashcardDb(pos: PartOfSpeech): string {
  switch (pos) {
    case "n":
      return "noun";
    case "v":
      return "verb";
    case "adj":
      return "adjective";
    case "adv":
      return "adverb";
    case "phrase":
      return "phrase";
    default:
      return "other";
  }
}

/** Short POS label for learners (n., v., …). */
export function dictionaryPosToShortLabel(pos: PartOfSpeech): string {
  const m: Record<PartOfSpeech, string> = {
    n: "n.",
    v: "v.",
    adj: "adj.",
    adv: "adv.",
    prep: "prep.",
    pron: "pron.",
    conj: "conj.",
    det: "det.",
    interj: "interj.",
    phrase: "phr.",
    other: "—",
  };
  return m[pos] ?? "—";
}

/** One-line vocab heading for flashcards: `word (adj.)` (editable single input). */
export function formatWordWithPosShort(
  lemma: string,
  pos: PartOfSpeech,
): string {
  const w = lemma.trim();
  const lab = dictionaryPosToShortLabel(pos);
  if (lab === "—") return w;
  return w ? `${w} (${lab})` : `(${lab})`;
}
