import type { Flashcard } from "@/lib/flashcard-storage";
import {
  buildSnapshotFromDraft,
  cardToEditableDraft,
  legacyFromDraft,
  type FlashcardSavePayload,
} from "@/lib/flashcard-sense-edit";
import { cardLemma } from "@/lib/flashcard-quiz";
import {
  formatFlashcardBilingualMeaning,
  flashcardMeaningHasVietnamese,
  normalizeFlashcardBilingualMeaning,
  parseFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";
import type { VocabAiEnrichment } from "@/lib/vocab-ai-tutor-context";

/** Merge AI gap-fill into card sense snapshot for save. */
export function buildFlashcardSaveFromEnrichment(
  card: Flashcard,
  enrich: VocabAiEnrichment,
): FlashcardSavePayload | null {
  const draft = cardToEditableDraft(card);
  let changed = false;
  const lemma = cardLemma(card) || draft.word.trim();

  if (!draft.sense.synonyms.length && enrich.synonyms?.length) {
    draft.sense.synonyms = enrich.synonyms
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    changed = true;
  }
  if (!draft.sense.antonyms.length && enrich.antonyms?.length) {
    draft.sense.antonyms = enrich.antonyms
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    changed = true;
  }
  if (!draft.sense.examples.some((e) => e.trim()) && enrich.examples?.length) {
    draft.sense.examples = enrich.examples
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 1);
    changed = true;
  }

  const currentMeaning = draft.sense.meaning.trim();
  if (enrich.vietnameseMeaning?.trim() && !flashcardMeaningHasVietnamese(currentMeaning)) {
    const parsed = parseFlashcardBilingualMeaning(currentMeaning);
    draft.sense.meaning = formatFlashcardBilingualMeaning(
      lemma,
      enrich.vietnameseMeaning,
      parsed.english || currentMeaning,
    );
    changed = true;
  } else if (flashcardMeaningHasVietnamese(currentMeaning)) {
    const normalized = normalizeFlashcardBilingualMeaning(lemma, currentMeaning);
    if (normalized !== currentMeaning) {
      draft.sense.meaning = normalized;
      changed = true;
    }
  }

  if (!changed) return null;

  const senseSnapshot = buildSnapshotFromDraft(draft, card.senseSnapshot);
  const legacy = legacyFromDraft(draft);
  return {
    id: card.id,
    word: draft.word.trim() || card.word,
    definition: legacy.definition,
    example: legacy.example,
    ipa: legacy.ipa,
    senseSnapshot,
  };
}
