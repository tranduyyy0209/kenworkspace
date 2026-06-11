import type { Flashcard } from "@/lib/flashcard-storage";
import {
  runFlashcardBulkMutation,
  updateFlashcard,
} from "@/lib/flashcard-storage";
import { normalizeLemmaKey } from "@/lib/flashcard-backfill-sense";
import { flashcardDrillLemma } from "@/lib/flashcard-display";
import {
  buildLemmaTidySavePayload,
  type LemmaTidySuggestion,
} from "@/lib/flashcard-lemma-tidy";

export type LemmaTidyBulkProgress = {
  done: number;
  total: number;
  currentWord: string;
};

export type LemmaTidyBulkResult = {
  updated: number;
  skipped: number;
  failed: number;
  total: number;
};

function existingLemmaKeys(cards: Flashcard[]): Set<string> {
  const keys = new Set<string>();
  for (const card of cards) {
    const lemma = flashcardDrillLemma(card.word, card.partOfSpeech).lemma;
    keys.add(
      `${normalizeLemmaKey(lemma)}:${(card.partOfSpeech ?? "").toLowerCase()}`,
    );
  }
  return keys;
}

/** Apply lemma suggestions; skips when the base form already exists on another card. */
export async function applyLemmaTidyBulk(
  cards: Flashcard[],
  suggestions: LemmaTidySuggestion[],
  opts?: {
    signal?: AbortSignal;
    onProgress?: (progress: LemmaTidyBulkProgress) => void;
  },
): Promise<LemmaTidyBulkResult> {
  const byId = new Map(cards.map((c) => [c.id, c]));
  const lemmaKeys = existingLemmaKeys(cards);
  const total = suggestions.length;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  await runFlashcardBulkMutation(async () => {
    for (let i = 0; i < suggestions.length; i++) {
      if (opts?.signal?.aborted) break;
      const row = suggestions[i]!;
      const card = byId.get(row.cardId);
      opts?.onProgress?.({
        done: i,
        total,
        currentWord: card?.word ?? row.currentWord,
      });
      if (!card) {
        skipped++;
        continue;
      }

      const targetKey = `${normalizeLemmaKey(row.lemma)}:${(card.partOfSpeech ?? "").toLowerCase()}`;
      const currentKey = `${normalizeLemmaKey(flashcardDrillLemma(card.word, card.partOfSpeech).lemma)}:${(card.partOfSpeech ?? "").toLowerCase()}`;
      if (targetKey !== currentKey && lemmaKeys.has(targetKey)) {
        skipped++;
        continue;
      }

      try {
        const payload = buildLemmaTidySavePayload(card, row.lemma);
        if (!payload) {
          skipped++;
          continue;
        }
        const saved = await updateFlashcard(
          payload.id,
          payload.word,
          payload.definition,
          payload.example,
          payload.ipa,
          payload.senseSnapshot,
          { skipNotify: true, skipDailyCounter: true },
        );
        if (saved) {
          updated++;
          lemmaKeys.delete(currentKey);
          lemmaKeys.add(targetKey);
        } else {
          skipped++;
        }
      } catch {
        failed++;
      }
      if (i > 0 && i % 2 === 0) {
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    }
  });

  opts?.onProgress?.({ done: total, total, currentWord: "" });
  return { updated, skipped, failed, total };
}
