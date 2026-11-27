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
  deleteVocabPushGate,
} from "@/lib/push/vocab-push-gate-db";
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

async function syncGateRowFromChallenge(
  db: SupabaseClient,
  userId: string,
  gateRow: VocabPushGateRow,
  challenge: VocabGateChallenge,
): Promise<void> {
  const def = plainTextFromMaybeHtml(gateRow.definition);
  const ex = plainTextFromMaybeHtml(gateRow.example);
  if (
    gateRow.word === challenge.word &&
    gateRow.word_key === challenge.wordKey &&
    gateRow.flashcard_id === challenge.flashcardId &&
    def === challenge.definition &&
    ex === challenge.example &&
    gateRow.part_of_speech === challenge.partOfSpeech &&
    gateRow.ipa === challenge.ipa
  ) {
    return;
  }

  await db
    .from("vocab_push_gate")
    .update({
      word: challenge.word,
      word_key: challenge.wordKey,
      flashcard_id: challenge.flashcardId,
      definition: challenge.definition,
      example: challenge.example,
      part_of_speech: challenge.partOfSpeech,
      ipa: challenge.ipa,
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", userId);
}

/** Overlay live flashcard (or IELTS) data onto a pending gate row. */
export async function hydrateVocabGateChallengeFromLive(
  db: SupabaseClient,
  userId: string,
  gateRow: VocabPushGateRow,
): Promise<VocabGateChallenge | null> {
  const base = gateRowToChallenge(gateRow);

  if (gateRow.source === "ielts") {
    const fromKey = await loadWordKeyChallenge(db, userId, gateRow.word_key);
    return fromKey ?? base;
  }

  let fresh: VocabGateChallenge | null = null;
  if (gateRow.flashcard_id) {
    fresh = await loadFlashcardChallenge(db, userId, gateRow.flashcard_id);
  }
  if (!fresh) {
    fresh = await loadWordKeyChallenge(db, userId, gateRow.word_key);
  }
  if (!fresh) {
    return base;
  }

  const merged: VocabGateChallenge = {
    ...base,
    wordKey: normalizeWordKey(fresh.word),
    flashcardId: fresh.flashcardId,
    word: fresh.word,
    definition: fresh.definition,
    example: fresh.example,
    partOfSpeech: fresh.partOfSpeech,
    ipa: fresh.ipa,
    source: fresh.source,
  };

  try {
    await syncGateRowFromChallenge(db, userId, gateRow, merged);
  } catch (err) {
    console.error("syncGateRowFromChallenge", err);
  }

  return merged;
}

/** An explicit cardId/wordKey hint (e.g. the user picked a specific flashcard
 *  to check) always wins — it means they asked for THAT word, not whatever
 *  the scheduler already had pending. Falls back to the stored gate row
 *  (the scheduled daily nudge), then null. */
export async function resolveVocabGateChallenge(
  db: SupabaseClient,
  userId: string,
  gateRow: VocabPushGateRow | undefined,
  hints: { cardId?: string; wordKey?: string },
): Promise<VocabGateChallenge | null> {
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

  if (gateRow) {
    return hydrateVocabGateChallengeFromLive(db, userId, gateRow);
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
