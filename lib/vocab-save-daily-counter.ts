import type { SupabaseClient } from "@supabase/supabase-js";

/** Saving flashcards no longer counts toward the daily vocab AI task. */
export type VocabSaveDailyCounterSnapshot = {
  vocabDailyCount: number;
  vocabDailyCompleted: boolean;
};

export async function incrementVocabSaveCountersServer(
  _db: SupabaseClient,
  _userId: string,
  _count: number,
): Promise<VocabSaveDailyCounterSnapshot | null> {
  return null;
}

export function publishVocabSaveDailyCounter(
  _snapshot: VocabSaveDailyCounterSnapshot | null | undefined,
): void {
  /* no-op — daily vocab task is AI discussion, not save count */
}

export function fallbackIncrementVocabSaveCounterClient(_times = 1): void {
  /* no-op */
}

export function applyVocabSaveDailyCounterFromResponse(
  _payload: {
    vocabDailyCount?: number | null;
    vocabDailyCompleted?: boolean;
    inserted?: number;
  },
  _insertedFallback = 1,
): void {
  /* no-op */
}
