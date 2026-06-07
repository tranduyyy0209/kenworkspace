import type { SupabaseClient } from "@supabase/supabase-js";
import { ieltsGuestFetch } from "@/lib/ielts-guest-fetch";
import {
  addDailyTaskCounterServer,
  incrementDailyTaskCounterServer,
} from "@/lib/daily-task-counter-server";
import { broadcastDailyCounterUpdate } from "@/lib/daily-task-counter-broadcast";
import {
  VOCAB_AI_COUNTER_KEY,
  VOCAB_AI_DAILY_LABEL,
  VOCAB_AI_DAILY_TARGET,
  VOCAB_AI_TASK_ID,
} from "@/lib/vocab-ai-daily";

export {
  VOCAB_AI_DAILY_LABEL as VOCAB_ADD_DAILY_LABEL,
  VOCAB_AI_DAILY_TARGET as VOCAB_ADD_DAILY_TARGET,
  VOCAB_AI_TASK_ID as VOCAB_ADD_TASK_ID,
  VOCAB_AI_COUNTER_KEY as VOCAB_SAVE_COUNTER_KEY,
};

export type VocabSaveDailyCounterSnapshot = {
  vocabDailyCount: number;
  vocabDailyCompleted: boolean;
};

export async function incrementVocabSaveCountersServer(
  db: SupabaseClient,
  userId: string,
  count: number,
): Promise<VocabSaveDailyCounterSnapshot | null> {
  const n = Math.floor(count);
  if (n <= 0) return null;

  const result =
    n === 1
      ? await incrementDailyTaskCounterServer(
          db,
          userId,
          VOCAB_AI_COUNTER_KEY,
          VOCAB_AI_TASK_ID,
        )
      : await addDailyTaskCounterServer(
          db,
          userId,
          VOCAB_AI_COUNTER_KEY,
          VOCAB_AI_TASK_ID,
          n,
        );

  if (!result) return null;
  return {
    vocabDailyCount: result.value,
    vocabDailyCompleted: result.completed,
  };
}

export function publishVocabSaveDailyCounter(
  snapshot: VocabSaveDailyCounterSnapshot | null | undefined,
): void {
  if (!snapshot || typeof window === "undefined") return;
  broadcastDailyCounterUpdate({
    counterKey: VOCAB_AI_COUNTER_KEY,
    value: snapshot.vocabDailyCount,
    taskKey: VOCAB_AI_TASK_ID,
    completed: snapshot.vocabDailyCompleted,
  });
}

export function fallbackIncrementVocabSaveCounterClient(times = 1): void {
  if (typeof window === "undefined") return;
  const delta = Math.max(1, Math.floor(times));
  void ieltsGuestFetch("/api/daily-tasks/counters", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      counterKey: VOCAB_AI_COUNTER_KEY,
      taskKey: VOCAB_AI_TASK_ID,
      mode: delta === 1 ? "increment" : "add",
      delta,
    }),
  })
    .then(async (res) => {
      if (!res.ok) return;
      const data = (await res.json()) as {
        value: number;
        completed: boolean;
      };
      publishVocabSaveDailyCounter({
        vocabDailyCount: data.value,
        vocabDailyCompleted: data.completed,
      });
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
