import type { DictionarySense } from "@/lib/types";
import type { Flashcard } from "@/lib/flashcard-storage";
import {
  buildSenseSnapshotFromEntry,
  getSelectedSense,
  legacyFieldsFromSnapshot,
  type FlashcardSenseSnapshot,
} from "@/lib/flashcard-sense-snapshot";
import type { DictionaryEntry } from "@/lib/types";
import { FLASHCARD_DICTIONARY_EXAMPLES_MAX } from "@/lib/flashcard-examples";

export type FlashcardSavePayload = {
  id: string;
  word: string;
  definition: string;
  example: string;
  ipa: string;
  senseSnapshot: FlashcardSenseSnapshot | null;
};

export type EditableSenseDraft = {
  word: string;
  ipa: string;
  wordFamily: string[];
  sense: DictionarySense;
  readingExampleHtml: string;
  selectedSenseIndex: number;
  snapshotLemma: string;
};

export function trimSenseExamples(
  examples: string[],
  max = FLASHCARD_DICTIONARY_EXAMPLES_MAX,
): string[] {
  return examples.map((e) => e.trim()).filter(Boolean).slice(0, max);
}

export function cardToEditableDraft(card: Flashcard): EditableSenseDraft {
  const snap = card.senseSnapshot;
  const sense = getSelectedSense(snap ?? undefined);
  if (sense && snap) {
    return {
      word: card.word,
      ipa: card.ipa ?? sense.ipaUs ?? "",
      wordFamily: [...(snap.wordFamily ?? [])],
      sense: {
        ...sense,
        examples: trimSenseExamples(sense.examples),
      },
      readingExampleHtml: card.example ?? "",
      selectedSenseIndex: snap.selectedSenseIndex,
      snapshotLemma: snap.lemma || card.word,
    };
  }
  return {
    word: card.word,
    ipa: card.ipa ?? "",
    wordFamily: [],
    sense: {
      partOfSpeech: (card.partOfSpeech as DictionarySense["partOfSpeech"]) ?? "other",
      level: "B1",
      ipaUs: card.ipa ?? "",
      meaning: card.definition?.replace(/<[^>]+>/g, " ").trim() || "",
      collocations: [],
      phrasalVerbs: [],
      synonyms: [],
      antonyms: [],
      examples: [],
    },
    readingExampleHtml: card.example ?? "",
    selectedSenseIndex: 0,
    snapshotLemma: card.word,
  };
}

export function buildSnapshotFromDraft(
  draft: EditableSenseDraft,
  prior?: FlashcardSenseSnapshot | null,
): FlashcardSenseSnapshot {
  const sense: DictionarySense = {
    ...draft.sense,
    ipaUs: draft.ipa.trim() || draft.sense.ipaUs.trim(),
    examples: trimSenseExamples(draft.sense.examples),
  };
  const senses = prior?.senses?.length
    ? prior.senses.map((s, i) =>
        i === draft.selectedSenseIndex ? sense : s,
      )
    : [sense];
  const idx = Math.min(
    Math.max(0, draft.selectedSenseIndex),
    senses.length - 1,
  );
  return {
    lemma: draft.snapshotLemma.trim() || draft.word.trim(),
    selectedSenseIndex: idx,
    wordFamily: draft.wordFamily.length ? draft.wordFamily : undefined,
    senses,
    contextExample: undefined,
  };
}

export function entryToEditableDraft(
  entry: DictionaryEntry,
  senseIndex: number,
  headingWord: string,
  readingExampleHtml: string,
): EditableSenseDraft {
  const idx = Math.min(
    Math.max(0, senseIndex),
    entry.senses.length - 1,
  );
  const sense = entry.senses[idx];
  return {
    word: headingWord,
    ipa: sense.ipaUs ?? "",
    wordFamily: [...(entry.wordFamily ?? [])],
    sense: {
      ...sense,
      examples: trimSenseExamples(sense.examples),
    },
    readingExampleHtml,
    selectedSenseIndex: idx,
    snapshotLemma: entry.word.trim(),
  };
}

export function applyDraftToEntry(
  entry: DictionaryEntry,
  draft: EditableSenseDraft,
): DictionaryEntry {
  const senses = entry.senses.map((s, i) =>
    i === draft.selectedSenseIndex
      ? {
          ...draft.sense,
          ipaUs: draft.ipa.trim() || draft.sense.ipaUs,
          examples: trimSenseExamples(draft.sense.examples),
        }
      : s,
  );
  return {
    ...entry,
    word: draft.snapshotLemma.trim() || entry.word,
    wordFamily: draft.wordFamily.length ? draft.wordFamily : undefined,
    senses,
  };
}

export function legacyFromDraft(draft: EditableSenseDraft): {
  definition: string;
  example: string;
  ipa: string;
} {
  const snap = buildSnapshotFromDraft(draft);
  const legacy = legacyFieldsFromSnapshot(snap);
  return {
    definition: legacy.definition,
    example: draft.readingExampleHtml.trim(),
    ipa: draft.ipa.trim() || legacy.ipa || "",
  };
}

export function snapshotFromEntryDraft(
  entry: DictionaryEntry,
  draft: EditableSenseDraft,
  contextPlain?: string,
): FlashcardSenseSnapshot | null {
  const merged = applyDraftToEntry(entry, draft);
  return buildSenseSnapshotFromEntry(
    merged,
    draft.selectedSenseIndex,
    contextPlain,
  );
}
