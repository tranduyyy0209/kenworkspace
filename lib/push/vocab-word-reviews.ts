import type { SupabaseClient } from "@supabase/supabase-js";
import { nextVocabReview, type VocabWordResult, type VocabWordReview } from "@/lib/push/vocab-word-schedule";

type Row = { word_key: string; step: number; failed: boolean; due_at: string };

const toReview = (r: Row): VocabWordReview => ({ step: r.step, failed: r.failed, dueAt: Date.parse(r.due_at) });

/** Every word this user has answered, by word key. */
export async function fetchVocabReviews(db: SupabaseClient, userId: string): Promise<Map<string, VocabWordReview>> {
  const { data, error } = await db
    .from("vocab_word_reviews")
    .select("word_key,step,failed,due_at")
    .eq("user_id", userId);
  if (error) throw error;
  return new Map(((data ?? []) as Row[]).map((r) => [r.word_key, toReview(r)]));
}

/**
 * Saves one answer. `scheduled`: it was the word in line. A word the user opened
 * from its flashcard before it is due does not move on (it was only just practised).
 */
export async function recordVocabReview(
  db: SupabaseClient,
  userId: string,
  wordKey: string,
  result: VocabWordResult,
  scheduled: boolean,
): Promise<void> {
  const { data, error } = await db
    .from("vocab_word_reviews")
    .select("word_key,step,failed,due_at")
    .eq("user_id", userId)
    .eq("word_key", wordKey)
    .maybeSingle();
  if (error) throw error;
  const prev = data ? toReview(data as Row) : undefined;
  const now = Date.now();
  if (result === "right" && !scheduled && prev && !prev.failed && prev.dueAt > now) return;
  const next = nextVocabReview(prev, result, now);
  const { error: saveError } = await db.from("vocab_word_reviews").upsert(
    {
      user_id: userId,
      word_key: wordKey,
      step: next.step,
      failed: next.failed,
      due_at: new Date(next.dueAt).toISOString(),
      last_at: new Date(now).toISOString(),
    },
    { onConflict: "user_id,word_key" },
  );
  if (saveError) throw saveError;
}
