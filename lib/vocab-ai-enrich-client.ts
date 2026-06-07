import type { Flashcard } from "@/lib/flashcard-storage";
import { updateFlashcard } from "@/lib/flashcard-storage";
import { getSelectedSense } from "@/lib/flashcard-sense-snapshot";
import { getAuthHeaders } from "@/lib/auth-context";
import { buildFlashcardSaveFromEnrichment } from "@/lib/vocab-ai-enrich-card";
import {
  applyVocabAiEnrichment,
  flashcardToVocabAiWord,
  getVocabAiSpeakGaps,
  vocabAiSpeakHasGaps,
  type VocabAiEnrichment,
  type VocabAiTutorWord,
} from "@/lib/vocab-ai-tutor-context";
import { plainTextForSpeech } from "@/lib/english-speech";

function rawMeaningFromCard(card: Flashcard): string {
  const sense = getSelectedSense(card.senseSnapshot);
  return plainTextForSpeech(sense?.meaning || card.definition).trim();
}

export async function fetchVocabAiEnrichment(
  word: VocabAiTutorWord,
  rawMeaning: string,
  signal?: AbortSignal,
): Promise<VocabAiEnrichment> {
  const gaps = getVocabAiSpeakGaps(word, rawMeaning);
  const needsAi =
    gaps.needsSynonyms ||
    gaps.needsAntonyms ||
    gaps.needsDictionaryExample ||
    gaps.needsVietnameseMeaning;
  if (!needsAi) return {};

  try {
    const res = await fetch("/api/flashcards/enrich-gaps", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...getAuthHeaders(),
      },
      body: JSON.stringify({
        word: word.lemma,
        partOfSpeech: word.partOfSpeech ?? undefined,
        meaning: rawMeaning,
        readingExample: word.readingExample || undefined,
        needsSynonyms: gaps.needsSynonyms,
        needsAntonyms: gaps.needsAntonyms,
        needsDictionaryExample: gaps.needsDictionaryExample,
        needsVietnameseMeaning: gaps.needsVietnameseMeaning,
      }),
      signal,
    });
    if (!res.ok) return {};
    return (await res.json()) as VocabAiEnrichment;
  } catch {
    return {};
  }
}

export async function enrichFlashcardForAiSpeak(
  card: Flashcard,
  signal?: AbortSignal,
): Promise<{ word: VocabAiTutorWord; updated: Flashcard | null }> {
  const base = flashcardToVocabAiWord(card);
  const rawMeaning = rawMeaningFromCard(card);

  try {
    if (!vocabAiSpeakHasGaps(base, rawMeaning)) {
      return { word: base, updated: null };
    }

    const gaps = getVocabAiSpeakGaps(base, rawMeaning);
    const needsAi =
      gaps.needsSynonyms ||
      gaps.needsAntonyms ||
      gaps.needsDictionaryExample ||
      gaps.needsVietnameseMeaning;

    const enrich = needsAi
      ? await fetchVocabAiEnrichment(base, rawMeaning, signal)
      : {};
    const enrichedWord = applyVocabAiEnrichment(base, enrich, rawMeaning);
    const payload = buildFlashcardSaveFromEnrichment(card, enrich);
    if (!payload) {
      return { word: enrichedWord, updated: null };
    }

    try {
      const updated = await updateFlashcard(
        payload.id,
        payload.word,
        payload.definition,
        payload.example,
        payload.ipa,
        payload.senseSnapshot,
      );
      return {
        word: updated ? flashcardToVocabAiWord(updated) : enrichedWord,
        updated,
      };
    } catch {
      return { word: enrichedWord, updated: null };
    }
  } catch {
    return { word: base, updated: null };
  }
}
