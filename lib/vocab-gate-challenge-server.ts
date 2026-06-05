import type { SupabaseClient } from "@supabase/supabase-js";
import {
  FLASHCARD_CARD_SELECT,
  mapFlashcardRow,
  type FlashcardApiRow,
} from "@/lib/flashcard-api-map";
import { resolveFlashcardIpa } from "@/lib/flashcard-display";
import { parseFlashcardSenseSnapshot } from "@/lib/flashcard-sense-snapshot";
import type { VocabPushGateRow } from "@/lib/push/vocab-push-gate-db";
import {
  flashcardRowToVocabItem,
  loadAllIeltsTopicVocab,
  loadUserFlashcardVocabByUserId,
  normalizeWordKey,
} from "@/lib/push/send-vocab-reminder";
import {
  plainTextFromMaybeHtml,
  type VocabGateChallenge,
} from "@/lib/vocab-gate-challenge";

export type { VocabGateChallenge };

function vocabItemToChallenge(item: {
  word: string;
  explanation?: string;
  definition?: string;
  example?: string;
  partOfSpeech?: string;
  ipa?: string;
  flashcardId?: string;
  source?: string;
}): VocabGateChallenge {
  const def = plainTextFromMaybeHtml(
    (typeof item.explanation === "string" ? item.explanation : "") ||
      (typeof item.definition === "string" ? item.definition : "") ||
      "",
  );
  return {
    wordKey: normalizeWordKey(item.word),
    flashcardId: item.flashcardId ?? null,
    word: item.word,
    definition: def,
    example: plainTextFromMaybeHtml(
      typeof item.example === "string" ? item.example : "",
    ),
    partOfSpeech: item.partOfSpeech ?? null,
    ipa: item.ipa ?? null,
    source: item.source ?? (item.flashcardId ? "flashcard" : "ielts"),
  };
}

async function loadFlashcardChallenge(
  db: SupabaseClient,
  userId: string,
  cardId: string,
): Promise<VocabGateChallenge | null> {
  const { data, error } = await db
    .from("flashcard_cards")
    .select(FLASHCARD_CARD_SELECT)
    .eq("id", cardId)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const mapped = mapFlashcardRow(data as FlashcardApiRow);
  const snapshot = parseFlashcardSenseSnapshot(mapped.senseSnapshot);
  const ipa =
    resolveFlashcardIpa({
      ipa: mapped.ipa,
      senseSnapshot: snapshot ?? undefined,
    }) ?? null;
  const item = flashcardRowToVocabItem(
    mapped.word,
    mapped.definition,
    mapped.example,
    mapped.partOfSpeech,
    undefined,
    mapped.isActive,
    ipa,
    mapped.senseSnapshot,
    mapped.id,
  );
  if (!item) return null;
  return vocabItemToChallenge({ ...item, source: "flashcard" });
}

async function loadWordKeyChallenge(
  db: SupabaseClient,
  userId: string,
  wordKey: string,
): Promise<VocabGateChallenge | null> {
  const key = wordKey.trim().toLowerCase();
  if (!key) return null;

  const flashByUser = await loadUserFlashcardVocabByUserId(db, [userId]);
  for (const item of flashByUser.get(userId) ?? []) {
    if (normalizeWordKey(item.word) === key) {
      return vocabItemToChallenge({ ...item, source: "flashcard" });
    }
  }

  for (const item of await loadAllIeltsTopicVocab(db)) {
    if (normalizeWordKey(item.word) === key) {
      return vocabItemToChallenge({ ...item, source: "ielts" });
    }
  }

  return null;
}

/** Gate row first; else resolve from push deep-link hints (cardId / wordKey). */
export async function resolveVocabGateChallenge(
  db: SupabaseClient,
  userId: string,
  gateRow: VocabPushGateRow | undefined,
  hints: { cardId?: string; wordKey?: string },
): Promise<VocabGateChallenge | null> {
  if (gateRow) return gateRowToChallenge(gateRow);

  const cardId = hints.cardId?.trim();
  if (cardId) {
    const fromCard = await loadFlashcardChallenge(db, userId, cardId);
    if (fromCard) return fromCard;
  }

  const wordKey = hints.wordKey?.trim();
  if (wordKey) {
    const fromKey = await loadWordKeyChallenge(db, userId, wordKey);
    if (fromKey) return fromKey;
  }

  return null;
}

export function gateRowToChallenge(row: VocabPushGateRow): VocabGateChallenge {
  return {
    wordKey: row.word_key,
    flashcardId: row.flashcard_id,
    word: row.word,
    definition: plainTextFromMaybeHtml(row.definition),
    example: plainTextFromMaybeHtml(row.example),
    partOfSpeech: row.part_of_speech,
    ipa: row.ipa,
    source: row.source,
  };
}
