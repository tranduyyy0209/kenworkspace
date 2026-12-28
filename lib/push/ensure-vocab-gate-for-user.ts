import type { SupabaseClient } from "@supabase/supabase-js";
import {
  deleteVocabPushGate,
  fetchVocabNextSendAt,
  fetchVocabPushGates,
  insertVocabPushGate,
  isMissingVocabPushGateTable,
} from "@/lib/push/vocab-push-gate-db";
import {
  buildSequentialVocabQueue,
  fetchVocabPushOffsets,
  loadAllIeltsTopicVocab,
  loadUserFlashcardVocabByUserId,
  normalizeWordKey,
} from "@/lib/push/send-vocab-reminder";
import { isVocabPushQuietNow } from "@/lib/push/vocab-push-schedule";
import { plainTextFromMaybeHtml } from "@/lib/vocab-gate-challenge";
import { gateRowToChallenge } from "@/lib/vocab-gate-challenge-server";
import type { VocabGateChallenge } from "@/lib/vocab-gate-challenge";
import type { VocabItem } from "@/lib/push/send-vocab-reminder";
import { fetchVocabReviews } from "@/lib/push/vocab-word-reviews";
import { pickVocabWord } from "@/lib/push/vocab-word-schedule";
import { fetchVocabDailyProgress } from "@/lib/push/vocab-daily-goal";

async function loadQueue(db: SupabaseClient, userId: string): Promise<VocabItem[]> {
  const [ieltsWords, flashByUser] = await Promise.all([
    loadAllIeltsTopicVocab(db),
    loadUserFlashcardVocabByUserId(db, [userId]),
  ]);
  return buildSequentialVocabQueue(flashByUser.get(userId) ?? [], ieltsWords);
}

function vocabItemToGateInsert(userId: string, item: VocabItem) {
  const def = plainTextFromMaybeHtml(
    (typeof item.explanation === "string" ? item.explanation : "") ||
      (typeof item.definition === "string" ? item.definition : "") ||
      "",
  );
  return {
    user_id: userId,
    word_key: normalizeWordKey(item.word),
    flashcard_id: item.flashcardId ?? null,
    word: item.word,
    definition: def,
    example: plainTextFromMaybeHtml(
      typeof item.example === "string" ? item.example : "",
    ),
    part_of_speech: item.partOfSpeech ?? null,
    ipa: item.ipa ?? null,
    source: item.flashcardId ? ("flashcard" as const) : ("ielts" as const),
  };
}

type EnsureVocabGateResult = {
  shouldShowPopup: boolean;
  pending: boolean;
  dailyComplete: boolean;
  quietHours: boolean;
  reminderCount: number;
  reminderTarget: number;
  challenge?: VocabGateChallenge;
  nextSendAt?: string | null;
};

/** In-app vocab gate: create or return pending word when the 15-minute slot is due. */
export async function ensureVocabGateForUser(
  db: SupabaseClient,
  userId: string,
  opts?: { force?: boolean },
): Promise<EnsureVocabGateResult> {
  const force = opts?.force === true;
  const progress = await fetchVocabDailyProgress(db, userId);
  const reminderTarget = progress.target;
  const reminderCount = progress.count;

  // Done for today → stop auto-popping the Check words modal (user can still open it by hand).
  if (!force && progress.met) {
    return {
      shouldShowPopup: false,
      pending: false,
      dailyComplete: true,
      quietHours: false,
      reminderCount,
      reminderTarget,
    };
  }

  if (!force && isVocabPushQuietNow()) {
    return {
      shouldShowPopup: false,
      pending: false,
      dailyComplete: false,
      quietHours: true,
      reminderCount,
      reminderTarget,
    };
  }

  try {
    const gates = await fetchVocabPushGates(db, [userId]);
    const existing = gates.get(userId);
    // Opened by hand: a waiting word that is no longer in the list makes way for one that is.
    let queue = force ? await loadQueue(db, userId) : null;
    const outdated =
      Boolean(existing && queue?.length) && !queue!.some((w) => normalizeWordKey(w.word) === existing!.word_key);
    if (outdated) await deleteVocabPushGate(db, userId);
    if (existing && !outdated) {
      // Poll path: use the gate row as-is. Full live hydrate runs when the modal opens (GET /api/push/vocab-gate).
      const challenge = gateRowToChallenge(existing);
      return {
        shouldShowPopup: true,
        pending: true,
        dailyComplete: false,
        quietHours: false,
        reminderCount,
        reminderTarget,
        challenge,
      };
    }

    const nextSendAt = (await fetchVocabNextSendAt(db, [userId])).get(userId);
    const now = Date.now();
    if (!force && nextSendAt && nextSendAt.getTime() > now) {
      return {
        shouldShowPopup: false,
        pending: false,
        dailyComplete: false,
        quietHours: false,
        reminderCount,
        reminderTarget,
        nextSendAt: nextSendAt.toISOString(),
      };
    }

    queue ??= await loadQueue(db, userId);
    if (queue.length === 0) {
      return {
        shouldShowPopup: false,
        pending: false,
        dailyComplete: false,
        quietHours: false,
        reminderCount,
        reminderTarget,
      };
    }

    const [offsets, reviews] = await Promise.all([
      fetchVocabPushOffsets(db, [userId]),
      fetchVocabReviews(db, userId),
    ]);
    const cursor = offsets.get(userId) ?? 0;
    const item = pickVocabWord(queue, cursor, reviews, normalizeWordKey, now, reminderCount);
    if (!item) {
      return {
        shouldShowPopup: false,
        pending: false,
        dailyComplete: false,
        quietHours: false,
        reminderCount,
        reminderTarget,
      };
    }

    // Keep the place itself, not a running total: with a total, adding one word to the list
    // moved the place and brought back words just done.
    if (cursor >= queue.length) {
      const { error } = await db
        .from("vocab_push_cursor")
        .update({ word_offset: cursor % queue.length })
        .eq("user_id", userId)
        .eq("word_offset", cursor);
      if (error) console.error("vocab cursor", error);
    }

    await insertVocabPushGate(db, vocabItemToGateInsert(userId, item));
    const challenge = {
      wordKey: normalizeWordKey(item.word),
      flashcardId: item.flashcardId ?? null,
      word: item.word,
      definition: plainTextFromMaybeHtml(
        (typeof item.explanation === "string" ? item.explanation : "") ||
          (typeof item.definition === "string" ? item.definition : "") ||
          "",
      ),
      example: plainTextFromMaybeHtml(
        typeof item.example === "string" ? item.example : "",
      ),
      partOfSpeech: item.partOfSpeech ?? null,
      ipa: item.ipa ?? null,
      source: item.flashcardId ? "flashcard" : "ielts",
    } satisfies VocabGateChallenge;

    return {
      shouldShowPopup: true,
      pending: true,
      dailyComplete: false,
      quietHours: false,
      reminderCount,
      reminderTarget,
      challenge,
    };
  } catch (e) {
    if (isMissingVocabPushGateTable(e)) {
      return {
        shouldShowPopup: false,
        pending: false,
        dailyComplete: false,
        quietHours: false,
        reminderCount,
        reminderTarget,
      };
    }
    throw e;
  }
}
