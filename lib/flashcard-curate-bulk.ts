import type { Flashcard } from "@/lib/flashcard-storage";
import {
  runFlashcardBulkMutation,
  updateFlashcard,
} from "@/lib/flashcard-storage";
import { fallbackIncrementVocabSaveCounterClient } from "@/lib/vocab-save-daily-counter";
import {
  buildCuratedFlashcardPayload,
  flashcardNeedsCurate,
} from "@/lib/flashcard-curate-card";

export type CurateBulkProgress = {
  done: number;
  total: number;
  currentWord: string;
};

export type CurateBulkResult = {
  updated: number;
  unchanged: number;
  failed: number;
  total: number;
};

export function countFlashcardsNeedingCurate(cards: Flashcard[]): number {
  let n = 0;
  for (const card of cards) {
    if (flashcardNeedsCurate(card)) n++;
  }
  return n;
}

const BULK_CURATE_YIELD_EVERY = 3;

/** Sequentially define / format / enrich cards that need gap-fill. */
export async function curateFlashcardsBulk(
  cards: Flashcard[],
  opts?: {
    signal?: AbortSignal;
    onProgress?: (progress: CurateBulkProgress) => void;
  },
): Promise<CurateBulkResult> {
  const targets = cards.filter(flashcardNeedsCurate);
  const total = targets.length;
  let updated = 0;
  let unchanged = 0;
  let failed = 0;

  await runFlashcardBulkMutation(async () => {
    for (let i = 0; i < targets.length; i++) {
      if (opts?.signal?.aborted) break;
      const card = targets[i]!;
      opts?.onProgress?.({
        done: i,
        total,
        currentWord: card.word,
      });
      try {
        const payload = await buildCuratedFlashcardPayload(card, opts?.signal);
        if (!payload) {
          unchanged++;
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
        if (saved) updated++;
        else unchanged++;
      } catch {
        failed++;
      }
      if (i > 0 && i % BULK_CURATE_YIELD_EVERY === 0) {
        await new Promise<void>((r) => setTimeout(r, 0));
      }
    }
  });

  if (updated > 0) {
    fallbackIncrementVocabSaveCounterClient(updated);
  }

  opts?.onProgress?.({ done: total, total, currentWord: "" });

  return { updated, unchanged, failed, total };
}
