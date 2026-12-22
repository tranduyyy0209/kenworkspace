import type { Flashcard } from "@/lib/flashcard-storage";
import { getSelectedSense } from "@/lib/flashcard-sense-snapshot";
import { cardLemma } from "@/lib/flashcard-quiz";
import { plainTextForSpeech } from "@/lib/english-speech";
import {
  flashcardMeaningHasVietnamese,
  flashcardMeaningNeedsLemmaPrefix,
  formatFlashcardBilingualMeaning,
  normalizeFlashcardBilingualMeaning,
  parseFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";

export type VocabAiTutorWord = {
  lemma: string;
  partOfSpeech: string | null;
  definition: string;
  synonyms: string[];
  antonyms: string[];
  dictionaryExamples: string[];
  readingExample: string;
};

export function flashcardToVocabAiWord(card: Flashcard): VocabAiTutorWord {
  const sense = getSelectedSense(card.senseSnapshot);
  return {
    lemma: cardLemma(card) || card.word.trim(),
    partOfSpeech:
      card.partOfSpeech ?? sense?.partOfSpeech ?? null,
    definition: plainTextForSpeech(
      sense?.meaning || card.definition,
    ).slice(0, 600),
    synonyms: [...(sense?.synonyms ?? [])],
    antonyms: [...(sense?.antonyms ?? [])],
    dictionaryExamples: (sense?.examples ?? [])
      .map((e) => plainTextForSpeech(e).trim())
      .filter(Boolean)
      .slice(0, 3),
    readingExample: plainTextForSpeech(card.example).slice(0, 400),
  };
}

type VocabAiSpeakGaps = {
  needsSynonyms: boolean;
  needsAntonyms: boolean;
  needsDictionaryExample: boolean;
  needsVietnameseMeaning: boolean;
  needsMeaningFormat: boolean;
};

export function getVocabAiSpeakGaps(
  word: VocabAiTutorWord,
  rawMeaning?: string,
): VocabAiSpeakGaps {
  const meaning = rawMeaning ?? word.definition;
  return {
    needsSynonyms: word.synonyms.length === 0,
    needsAntonyms: word.antonyms.length === 0,
    needsDictionaryExample: word.dictionaryExamples.length === 0,
    needsVietnameseMeaning: !flashcardMeaningHasVietnamese(meaning),
    needsMeaningFormat: flashcardMeaningNeedsLemmaPrefix(word.lemma, meaning),
  };
}

export function vocabAiSpeakHasGaps(
  word: VocabAiTutorWord,
  rawMeaning?: string,
): boolean {
  const g = getVocabAiSpeakGaps(word, rawMeaning);
  return (
    g.needsSynonyms ||
    g.needsAntonyms ||
    g.needsDictionaryExample ||
    g.needsVietnameseMeaning ||
    g.needsMeaningFormat
  );
}

export type VocabAiEnrichment = {
  synonyms?: string[];
  antonyms?: string[];
  examples?: string[];
  vietnameseMeaning?: string;
};

export function applyVocabAiEnrichment(
  word: VocabAiTutorWord,
  enrich: VocabAiEnrichment,
  rawMeaning?: string,
): VocabAiTutorWord {
  let definition = rawMeaning ?? word.definition;
  if (enrich.vietnameseMeaning?.trim()) {
    const parsed = parseFlashcardBilingualMeaning(definition);
    definition = formatFlashcardBilingualMeaning(
      word.lemma,
      enrich.vietnameseMeaning,
      parsed.english || definition,
    );
  } else if (flashcardMeaningNeedsLemmaPrefix(word.lemma, definition)) {
    definition = normalizeFlashcardBilingualMeaning(word.lemma, definition);
  }

  return {
    ...word,
    definition,
    synonyms: word.synonyms.length
      ? word.synonyms
      : (enrich.synonyms ?? []).map((s) => s.trim()).filter(Boolean),
    antonyms: word.antonyms.length
      ? word.antonyms
      : (enrich.antonyms ?? []).map((s) => s.trim()).filter(Boolean),
    dictionaryExamples: word.dictionaryExamples.length
      ? word.dictionaryExamples
      : (enrich.examples ?? []).map((s) => s.trim()).filter(Boolean),
  };
}
