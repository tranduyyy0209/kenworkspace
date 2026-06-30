import type { DictionaryEntry, DictionarySense, PartOfSpeech } from "@/lib/types";
import { dictionaryPosToFlashcardDb } from "@/lib/dictionary-pos";

/** Persisted on `flashcard_cards.sense_snapshot` (jsonb). */
export type FlashcardSenseSnapshot = {
  /** Lemma from define (not the display heading with POS). */
  lemma: string;
  selectedSenseIndex: number;
  wordFamily?: string[];
  senses: DictionarySense[];
  /** Plain text from reading highlight (optional). */
  contextExample?: string;
};

const POS_SET = new Set([
  "n",
  "v",
  "adj",
  "adv",
  "prep",
  "pron",
  "conj",
  "det",
  "interj",
  "phrase",
  "other",
]);

const LEVEL_SET = new Set(["A1", "A2", "B1", "B2", "C1", "C2"]);

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is string => typeof x === "string")
    .map((s) => s.trim())
    .filter(Boolean);
}

function parseSense(raw: unknown): DictionarySense | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const pos = typeof o.partOfSpeech === "string" ? o.partOfSpeech : "other";
  const partOfSpeech = POS_SET.has(pos) ? (pos as PartOfSpeech) : "other";
  const levelRaw = typeof o.level === "string" ? o.level : "B1";
  const level = LEVEL_SET.has(levelRaw) ? levelRaw : "B1";
  const meaning = typeof o.meaning === "string" ? o.meaning.trim() : "";
  if (!meaning) return null;
  return {
    partOfSpeech,
    level: level as DictionarySense["level"],
    ipaUs: typeof o.ipaUs === "string" ? o.ipaUs.trim() : "",
    meaning,
    collocations: asStringArray(o.collocations),
    phrasalVerbs: asStringArray(o.phrasalVerbs),
    synonyms: asStringArray(o.synonyms),
    antonyms: asStringArray(o.antonyms),
    paraphrases: asStringArray(o.paraphrases),
    examples: asStringArray(o.examples),
  };
}

/** Parse DB jsonb or API body; returns null if invalid or empty senses. */
export function parseFlashcardSenseSnapshot(
  raw: unknown,
): FlashcardSenseSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const senses = Array.isArray(o.senses)
    ? o.senses.map(parseSense).filter((s): s is DictionarySense => s != null)
    : [];
  if (senses.length === 0) return null;
  const idxRaw =
    typeof o.selectedSenseIndex === "number"
      ? o.selectedSenseIndex
      : typeof o.selectedSenseIndex === "string"
        ? parseInt(o.selectedSenseIndex, 10)
        : 0;
  const selectedSenseIndex = Math.min(
    Math.max(0, Number.isFinite(idxRaw) ? idxRaw : 0),
    senses.length - 1,
  );
  const lemma =
    typeof o.lemma === "string" && o.lemma.trim()
      ? o.lemma.trim()
      : typeof o.word === "string" && o.word.trim()
        ? o.word.trim()
        : "";
  return {
    lemma,
    selectedSenseIndex,
    wordFamily: asStringArray(o.wordFamily),
    senses,
    contextExample:
      typeof o.contextExample === "string"
        ? o.contextExample.trim() || undefined
        : undefined,
  };
}

export function buildSenseSnapshotFromEntry(
  entry: DictionaryEntry,
  selectedSenseIndex: number,
  contextExample?: string,
): FlashcardSenseSnapshot | null {
  if (!entry.senses?.length) return null;
  const idx = Math.min(
    Math.max(0, selectedSenseIndex),
    entry.senses.length - 1,
  );
  return {
    lemma: entry.word.trim(),
    selectedSenseIndex: idx,
    wordFamily: entry.wordFamily?.length ? [...entry.wordFamily] : undefined,
    senses: entry.senses.map((s) => ({ ...s })),
    contextExample: contextExample?.trim() || undefined,
  };
}

export function getSelectedSense(
  snapshot: FlashcardSenseSnapshot | null | undefined,
): DictionarySense | null {
  if (!snapshot?.senses?.length) return null;
  const idx = Math.min(
    Math.max(0, snapshot.selectedSenseIndex),
    snapshot.senses.length - 1,
  );
  return snapshot.senses[idx] ?? null;
}

/** Flat columns for push / legacy drill when saving a rich card. */
export function legacyFieldsFromSnapshot(
  snapshot: FlashcardSenseSnapshot,
): {
  definition: string;
  part_of_speech: string;
  ipa: string | null;
  shortMeaning: string;
} {
  const sense = getSelectedSense(snapshot);
  if (!sense) {
    return {
      definition: "",
      part_of_speech: "other",
      ipa: null,
      shortMeaning: "",
    };
  }
  const def = sense.meaning.trim();
  const short =
    def.length > 80 ? `${def.slice(0, 77).trim()}…` : def;
  return {
    definition: def,
    part_of_speech: dictionaryPosToFlashcardDb(sense.partOfSpeech),
    ipa: sense.ipaUs.trim() || null,
    shortMeaning: short,
  };
}
