import type { DictionaryEntry } from "@/lib/types";
import type { Flashcard } from "@/lib/flashcard-storage";
import { cardLemma } from "@/lib/flashcard-quiz";
import {
  flashcardHeading,
  parseFlashcardHeadingLine,
} from "@/lib/flashcard-display";
import { normalizeFlashcardIpa } from "@/lib/flashcard-ipa";
import { formatWordWithPosShort } from "@/lib/dictionary-pos";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import {
  buildSnapshotFromDraft,
  cardToEditableDraft,
  entryToEditableDraft,
  legacyFromDraft,
  type EditableSenseDraft,
  type FlashcardSavePayload,
} from "@/lib/flashcard-sense-edit";
import type { FlashcardSenseSnapshot } from "@/lib/flashcard-sense-snapshot";
import { getSelectedSense } from "@/lib/flashcard-sense-snapshot";
import {
  flashcardMeaningHasVietnamese,
  flashcardMeaningNeedsLemmaPrefix,
  normalizeFlashcardBilingualMeaning,
} from "@/lib/flashcard-bilingual-meaning";
import {
  buildFlashcardSaveFromEnrichment,
} from "@/lib/vocab-ai-enrich-card";
import {
  fetchVocabAiEnrichment,
} from "@/lib/vocab-ai-enrich-client";
import type { VocabAiEnrichment } from "@/lib/vocab-ai-tutor-context";
import {
  flashcardToVocabAiWord,
  getVocabAiSpeakGaps,
  vocabAiSpeakHasGaps,
} from "@/lib/vocab-ai-tutor-context";
import { plainTextForSpeech } from "@/lib/english-speech";

function plainExampleHtml(card: Flashcard): string {
  return card.example?.trim() ?? "";
}

function flashcardFromDraft(card: Flashcard, draft: EditableSenseDraft): Flashcard {
  const snap = buildSnapshotFromDraft(draft, card.senseSnapshot);
  const legacy = legacyFromDraft(draft);
  return {
    ...card,
    word: draft.word.trim() || card.word,
    definition: legacy.definition,
    example: legacy.example,
    ipa: legacy.ipa,
    partOfSpeech: draft.sense.partOfSpeech,
    senseSnapshot: snap,
  };
}

function buildSavePayloadFromDraft(
  card: Flashcard,
  draft: EditableSenseDraft,
): FlashcardSavePayload {
  const legacy = legacyFromDraft(draft);
  return {
    id: card.id,
    word: draft.word.trim() || card.word,
    definition: legacy.definition,
    example: legacy.example,
    ipa: legacy.ipa,
    senseSnapshot: buildSnapshotFromDraft(draft, card.senseSnapshot),
  };
}

function snapshotJson(v: FlashcardSenseSnapshot | null | undefined): string {
  return JSON.stringify(v ?? null);
}

export function curatePayloadDiffers(
  card: Flashcard,
  payload: FlashcardSavePayload,
): boolean {
  return (
    payload.word !== card.word ||
    payload.definition !== (card.definition ?? "") ||
    payload.example !== (card.example ?? "") ||
    (payload.ipa ?? "") !== (card.ipa ?? "") ||
    snapshotJson(payload.senseSnapshot) !== snapshotJson(card.senseSnapshot)
  );
}

function plainTextFromHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

export function flashcardNeedsCurate(card: Flashcard): boolean {
  const sense = getSelectedSense(card.senseSnapshot ?? undefined);
  const meaning =
    sense?.meaning?.trim() || plainTextFromHtml(card.definition ?? "");
  if (!meaning) return true;

  const { lemma } = flashcardHeading(card.word, card.partOfSpeech);
  const ipa = (card.ipa ?? sense?.ipaUs ?? "").trim();
  if (!ipa && !/\([^)]+\)/.test(card.word)) return true;

  if (lemma && flashcardMeaningNeedsLemmaPrefix(lemma, meaning)) return true;
  if (
    lemma &&
    flashcardMeaningHasVietnamese(meaning) &&
    normalizeFlashcardBilingualMeaning(lemma, meaning) !== meaning
  ) {
    return true;
  }

  const working = {
    ...card,
    definition: meaning,
    partOfSpeech: card.partOfSpeech ?? sense?.partOfSpeech,
    senseSnapshot: card.senseSnapshot,
  };
  return vocabAiSpeakHasGaps(flashcardToVocabAiWord(working), meaning);
}

/** Normalize headword, IPA, and bilingual meaning line without AI. */
export function applyLocalCurateFormat(draft: EditableSenseDraft): boolean {
  let changed = false;
  const parsed = parseFlashcardHeadingLine(draft.word);
  if (parsed.ipa && !draft.ipa.trim()) {
    draft.ipa = parsed.ipa;
    if (parsed.word !== draft.word) {
      draft.word = parsed.word;
    }
    changed = true;
  }

  const { lemma } = flashcardHeading(draft.word, draft.sense.partOfSpeech);
  const properWord = formatWordWithPosShort(lemma, draft.sense.partOfSpeech);
  if (properWord && draft.word.trim() !== properWord) {
    draft.word = properWord;
    changed = true;
  }

  const ipa =
    normalizeFlashcardIpa(draft.ipa.trim() || draft.sense.ipaUs.trim()) ?? "";
  if (ipa && draft.ipa !== ipa) {
    draft.ipa = ipa;
    changed = true;
  }
  if (ipa && draft.sense.ipaUs !== ipa) {
    draft.sense = { ...draft.sense, ipaUs: ipa };
    changed = true;
  }

  const meaning = draft.sense.meaning.trim();
  if (meaning && lemma) {
    const normalized = normalizeFlashcardBilingualMeaning(lemma, meaning);
    if (normalized !== meaning) {
      draft.sense = { ...draft.sense, meaning: normalized };
      changed = true;
    }
  }

  return changed;
}

async function fetchDictionaryEntry(
  lookupWord: string,
  signal?: AbortSignal,
): Promise<DictionaryEntry | null> {
  const w = lookupWord.trim();
  if (w.length < 2) return null;
  try {
    const res = await ieltsGuestFetch("/api/define", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: w }),
      signal,
    } as RequestInit);
    const data = (await res.json()) as DictionaryEntry & { error?: string };
    if (data?.error || !data?.senses?.length) return null;
    return data;
  } catch {
    return null;
  }
}

function pickSenseIndex(entry: DictionaryEntry, card: Flashcard): number {
  const targetPos = (
    card.partOfSpeech ??
    cardToEditableDraft(card).sense.partOfSpeech
  )
    ?.trim()
    .toLowerCase();
  if (!targetPos) return 0;
  const idx = entry.senses.findIndex(
    (s) => s.partOfSpeech.trim().toLowerCase() === targetPos,
  );
  return idx >= 0 ? idx : 0;
}

function mergeEnrichmentIntoDraft(
  card: Flashcard,
  draft: EditableSenseDraft,
  enrich: VocabAiEnrichment,
): EditableSenseDraft {
  const working = flashcardFromDraft(card, draft);
  const payload = buildFlashcardSaveFromEnrichment(working, enrich);
  if (!payload?.senseSnapshot) return draft;
  return cardToEditableDraft({
    ...working,
    word: payload.word,
    definition: payload.definition,
    example: payload.example,
    ipa: payload.ipa,
    senseSnapshot: payload.senseSnapshot,
  });
}

/** Build save payload: define missing fields, normalize format, AI gap-fill. */
export async function buildCuratedFlashcardPayload(
  card: Flashcard,
  signal?: AbortSignal,
): Promise<FlashcardSavePayload | null> {
  let draft = cardToEditableDraft(card);

  if (!draft.sense.meaning.trim()) {
    const lookup =
      cardLemma(card) ||
      flashcardHeading(card.word, card.partOfSpeech).lemma ||
      draft.word.trim();
    const entry = await fetchDictionaryEntry(lookup, signal);
    if (entry) {
      const senseIdx = pickSenseIndex(entry, card);
      const sense = entry.senses[senseIdx]!;
      const heading = formatWordWithPosShort(entry.word, sense.partOfSpeech);
      draft = entryToEditableDraft(
        entry,
        senseIdx,
        heading,
        plainExampleHtml(card),
      );
    }
  }

  applyLocalCurateFormat(draft);

  let working = flashcardFromDraft(card, draft);
  let rawMeaning = plainTextForSpeech(
    draft.sense.meaning || working.definition,
  ).trim();

  if (rawMeaning && vocabAiSpeakHasGaps(flashcardToVocabAiWord(working), rawMeaning)) {
    const gaps = getVocabAiSpeakGaps(flashcardToVocabAiWord(working), rawMeaning);
    const needsAi =
      gaps.needsSynonyms ||
      gaps.needsAntonyms ||
      gaps.needsDictionaryExample ||
      gaps.needsVietnameseMeaning;
    const enrich = needsAi
      ? await fetchVocabAiEnrichment(
          flashcardToVocabAiWord(working),
          rawMeaning,
          signal,
        )
      : {};
    draft = mergeEnrichmentIntoDraft(card, draft, enrich);
    applyLocalCurateFormat(draft);
    working = flashcardFromDraft(card, draft);
    rawMeaning = plainTextForSpeech(
      draft.sense.meaning || working.definition,
    ).trim();
  }

  const payload = buildSavePayloadFromDraft(card, draft);
  return curatePayloadDiffers(card, payload) ? payload : null;
}
