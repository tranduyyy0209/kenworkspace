import type { TranslationKey } from "@/lib/i18n";
import type { PartOfSpeech } from "@/lib/types";

export const DICTIONARY_POS_KEYS: Record<string, TranslationKey> = {
  n: "posNoun",
  v: "posVerb",
  adj: "posAdj",
  adv: "posAdv",
  prep: "posPrep",
  pron: "posPron",
  conj: "posConj",
  det: "posDet",
  interj: "posInterj",
  phrase: "posPhrase",
  other: "posOther",
};

export function dictionaryPosLabel(
  pos: string,
  t: (k: TranslationKey) => string,
): string {
  return t(DICTIONARY_POS_KEYS[pos] ?? "posOther");
}
