import type { SupabaseClient } from "@supabase/supabase-js";
import { incrementDailyTaskCounterServer } from "@/lib/daily-task-counter-server";

/** Daily task "Save 5 words" — one +1 per new vocab card saved (any entry point). */
export const VOCAB_SAVE_COUNTER_KEY = "vocab";
export const VOCAB_SAVE_TASK_ID = "vocab_10";

export type VocabSaveDailyCounterSnapshot = {
  vocabDailyCount: number;
  vocabDailyCompleted: boolean;
};

/** Server: +1 per new flashcard row (call once per inserted card). */
export async function incrementVocabSaveCountersServer(
  db: SupabaseClient,
  userId: string,
  count: number,
): Promise<VocabSaveDailyCounterSnapshot | null> {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return null;

  let last: Awaited<ReturnType<typeof incrementDailyTaskCounterServer>> = null;
  for (let i = 0; i < n; i++) {
    last = await incrementDailyTaskCounterServer(
      db,
      userId,
      VOCAB_SAVE_COUNTER_KEY,
      VOCAB_SAVE_TASK_ID,
    );
  }
  if (!last) return null;
  return {
    vocabDailyCount: last.value,
    vocabDailyCompleted: last.completed,
  };
}

/** Sync sidebar after API saved a card (or bulk import). */
export function publishVocabSaveDailyCounter(
  snapshot: VocabSaveDailyCounterSnapshot | null | undefined,
): void {
  if (typeof window === "undefined" || !snapshot) return;
  import("@/components/daily-tasks/daily-tasks-auto-detect")
    .then(({ publishVocabCounterFromServer }) =>
      publishVocabCounterFromServer(
        snapshot.vocabDailyCount,
        snapshot.vocabDailyCompleted,
      ),
    )
    .catch(() => {});
}

/** If the API did not return a counter (legacy / misconfigured template), bump from the client. */
export function fallbackIncrementVocabSaveCounterClient(times = 1): void {
  if (typeof window === "undefined") return;
  const n = Math.max(0, Math.floor(times));
  import("@/components/daily-tasks/daily-tasks-auto-detect")
    .then(({ incrementVocabCounter }) => {
      for (let i = 0; i < n; i++) incrementVocabCounter();
    })
    .catch(() => {});
}

export function applyVocabSaveDailyCounterFromResponse(
  payload: {
    vocabDailyCount?: number | null;
    vocabDailyCompleted?: boolean;
    inserted?: number;
  },
  insertedFallback = 1,
): void {
  if (typeof payload.vocabDailyCount === "number") {
    publishVocabSaveDailyCounter({
      vocabDailyCount: payload.vocabDailyCount,
      vocabDailyCompleted: payload.vocabDailyCompleted === true,
    });
    return;
  }
  const n =
    typeof payload.inserted === "number" && payload.inserted > 0
      ? payload.inserted
      : insertedFallback;
  fallbackIncrementVocabSaveCounterClient(n);
}
