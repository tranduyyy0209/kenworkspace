import type { DictionaryEntry, DictionarySense, PartOfSpeech } from "@/lib/types";
import {
  buildSenseSnapshotFromEntry,
  legacyFieldsFromSnapshot,
  type FlashcardSenseSnapshot,
} from "@/lib/flashcard-sense-snapshot";
import {
  dictionaryPosToFlashcardDb,
  formatWordWithPosShort,
} from "@/lib/dictionary-pos";
import { flashcardHeading } from "@/lib/flashcard-display";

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

const DB_POS_TO_CODE: Record<string, PartOfSpeech> = {
  noun: "n",
  verb: "v",
  adjective: "adj",
  adverb: "adv",
  phrase: "phrase",
  other: "other",
};

const PAREN_POS_TO_CODE: Record<string, PartOfSpeech> = {
  n: "n",
  "n.": "n",
  noun: "n",
  v: "v",
  "v.": "v",
  verb: "v",
  adj: "adj",
  "adj.": "adj",
  adjective: "adj",
  adv: "adv",
  "adv.": "adv",
  adverb: "adv",
  phr: "phrase",
  "phr.": "phrase",
  phrase: "phrase",
};

export type FlashcardBackfillRow = {
  id: string;
  user_id: string;
  word: string;
  definition: string | null;
  example: string | null;
  part_of_speech: string | null;
  ipa: string | null;
};

export function normalizeLemmaKey(word: string): string {
  const { lemma } = flashcardHeading(word);
  return lemma.toLowerCase().trim();
}

export function plainTextFromHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function posFromCardWord(word: string): PartOfSpeech | null {
  const { posLabel } = flashcardHeading(word);
  if (!posLabel) return null;
  const key = posLabel.toLowerCase().replace(/\.$/, "");
  return PAREN_POS_TO_CODE[posLabel.toLowerCase()] ??
    PAREN_POS_TO_CODE[key] ??
    null;
}

function posFromDbColumn(partOfSpeech: string | null | undefined): PartOfSpeech | null {
  if (!partOfSpeech) return null;
  return DB_POS_TO_CODE[partOfSpeech.trim().toLowerCase()] ?? null;
}

function meaningOverlapScore(a: string, b: string): number {
  const wa = new Set(
    a
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
  const wb = new Set(
    b
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
  if (wa.size === 0 || wb.size === 0) return 0;
  let hit = 0;
  for (const w of wa) {
    if (wb.has(w)) hit++;
  }
  return hit / Math.max(wa.size, wb.size);
}

/** Pick the sense that best matches the legacy card fields. */
export function pickSenseIndexForCard(
  entry: DictionaryEntry,
  card: FlashcardBackfillRow,
): number {
  const senses = entry.senses ?? [];
  if (senses.length <= 1) return 0;

  const preferred =
    posFromCardWord(card.word) ?? posFromDbColumn(card.part_of_speech);
  const legacyMeaning = plainTextFromHtml(card.definition ?? "");

  let candidates = senses.map((_, i) => i);
  if (preferred) {
    const byPos = senses
      .map((s, i) => (s.partOfSpeech === preferred ? i : -1))
      .filter((i) => i >= 0);
    if (byPos.length > 0) candidates = byPos;
  }

  if (legacyMeaning.length >= 8 && candidates.length > 1) {
    let best = candidates[0]!;
    let bestScore = -1;
    for (const i of candidates) {
      const score = meaningOverlapScore(legacyMeaning, senses[i]!.meaning);
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  return candidates[0] ?? 0;
}

export function buildBackfillUpdate(
  entry: DictionaryEntry,
  card: FlashcardBackfillRow,
): {
  sense_snapshot: FlashcardSenseSnapshot;
  word: string;
  definition: string;
  example: string;
  part_of_speech: string;
  ipa: string | null;
  short_definition: string | null;
} | null {
  if (!entry.senses?.length) return null;

  const senseIndex = pickSenseIndexForCard(entry, card);
  const contextPlain = plainTextFromHtml(card.example ?? "");
  const snapshot = buildSenseSnapshotFromEntry(
    entry,
    senseIndex,
    contextPlain || undefined,
  );
  if (!snapshot) return null;

  const legacy = legacyFieldsFromSnapshot(snapshot);
  const sense = entry.senses[senseIndex]!;
  const { lemma } = flashcardHeading(card.word);
  const displayWord = formatWordWithPosShort(
    entry.word.trim() || lemma,
    sense.partOfSpeech,
  );

  return {
    sense_snapshot: snapshot,
    word: displayWord.slice(0, 500),
    definition: legacy.definition.slice(0, 5000),
    example: (card.example ?? "").trim().slice(0, 5000),
    part_of_speech: legacy.part_of_speech,
    ipa: legacy.ipa,
    short_definition: legacy.shortMeaning.slice(0, 60) || null,
  };
}

export function parseLibrarySenses(raw: unknown): DictionarySense[] | null {
  if (!Array.isArray(raw)) return null;
  const senses: DictionarySense[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const pos = typeof o.partOfSpeech === "string" ? o.partOfSpeech : "other";
    const meaning = typeof o.meaning === "string" ? o.meaning.trim() : "";
    if (!meaning) continue;
    senses.push({
      partOfSpeech: (POS_SET.has(pos) ? pos : "other") as PartOfSpeech,
      level: (typeof o.level === "string" && LEVEL_SET.has(o.level)
        ? o.level
        : "B1") as DictionarySense["level"],
      ipaUs: typeof o.ipaUs === "string" ? o.ipaUs : "",
      meaning,
      collocations: Array.isArray(o.collocations)
        ? o.collocations.filter((x): x is string => typeof x === "string")
        : [],
      phrasalVerbs: Array.isArray(o.phrasalVerbs)
        ? o.phrasalVerbs.filter((x): x is string => typeof x === "string")
        : [],
      synonyms: Array.isArray(o.synonyms)
        ? o.synonyms.filter((x): x is string => typeof x === "string")
        : [],
      antonyms: Array.isArray(o.antonyms)
        ? o.antonyms.filter((x): x is string => typeof x === "string")
        : [],
      examples: Array.isArray(o.examples)
        ? o.examples.filter((x): x is string => typeof x === "string")
        : [],
    });
  }
  return senses.length > 0 ? senses : null;
}
