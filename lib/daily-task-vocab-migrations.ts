import type { SupabaseClient } from "@supabase/supabase-js";
import {
  VOCAB_ADD_DAILY_LABEL,
  VOCAB_ADD_DAILY_TARGET,
} from "@/lib/vocab-save-daily-counter";

export const VOCAB_ADD_FIVE_TASK_ID = "vocab_add_5";
export const VOCAB_ADD_FIVE_LABEL = VOCAB_ADD_DAILY_LABEL;
export const VOCAB_ADD_FIVE_TARGET = VOCAB_ADD_DAILY_TARGET;

type TemplateRow = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: boolean;
};

const VOCAB_ADD_FIVE_ANCHOR_IDS = new Set([
  "vocab_10",
  "vocab_practice_daily",
  "flashcards_10",
  "flashcards",
]);

function hasVocabDeckTasks(rows: TemplateRow[]): boolean {
  return rows.some(
    (r) =>
      VOCAB_ADD_FIVE_ANCHOR_IDS.has(r.id) ||
      r.href === "/flashcards" ||
      r.href.startsWith("/flashcards/"),
  );
}

/**
 * Ensure the daily "edit 5 vocabulary cards" counter task exists for users who already
 * have vocabulary-related templates. Idempotent.
 */
export async function ensureVocabAddFiveTemplate(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  if (rows.some((r) => r.id === VOCAB_ADD_FIVE_TASK_ID)) {
    const row = rows.find((r) => r.id === VOCAB_ADD_FIVE_TASK_ID)!;
    if (
      row.target_count !== VOCAB_ADD_FIVE_TARGET ||
      row.label !== VOCAB_ADD_FIVE_LABEL
    ) {
      const { error } = await db
        .from("daily_task_templates")
        .update({
          label: VOCAB_ADD_FIVE_LABEL,
          target_count: VOCAB_ADD_FIVE_TARGET,
          href: "/flashcards",
        })
        .eq("user_id", userId)
        .eq("id", VOCAB_ADD_FIVE_TASK_ID);
      if (error) {
        console.error("ensureVocabAddFiveTemplate update", error.message);
      } else {
        row.label = VOCAB_ADD_FIVE_LABEL;
        row.target_count = VOCAB_ADD_FIVE_TARGET;
        row.href = "/flashcards";
      }
    }
    return rows;
  }

  if (!hasVocabDeckTasks(rows)) return rows;

  const anchor =
    rows.find((r) => r.id === "vocab_10") ??
    rows.find((r) => r.id === "vocab_practice_daily") ??
    rows.find((r) => VOCAB_ADD_FIVE_ANCHOR_IDS.has(r.id));
  const insertAt = anchor?.sort_order ?? 4;

  const { data: bumpRows, error: bumpSelectErr } = await db
    .from("daily_task_templates")
    .select("id, sort_order")
    .eq("user_id", userId)
    .gte("sort_order", insertAt);
  if (bumpSelectErr) {
    console.error("ensureVocabAddFiveTemplate bump select", bumpSelectErr.message);
    return rows;
  }

  for (const r of bumpRows ?? []) {
    const { error } = await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
    if (error) {
      console.error("ensureVocabAddFiveTemplate bump", error.message);
      return rows;
    }
  }

  const { error: insertErr } = await db.from("daily_task_templates").insert({
    user_id: userId,
    id: VOCAB_ADD_FIVE_TASK_ID,
    label: VOCAB_ADD_FIVE_LABEL,
    href: "/flashcards",
    sort_order: insertAt,
    target_count: VOCAB_ADD_FIVE_TARGET,
    is_default: true,
  });
  if (insertErr) {
    console.error("ensureVocabAddFiveTemplate insert", insertErr.message);
    return rows;
  }

  const { data: refreshed, error: fetchErr } = await db
    .from("daily_task_templates")
    .select("id, label, href, sort_order, target_count, is_default")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  if (fetchErr) {
    console.error("ensureVocabAddFiveTemplate fetch", fetchErr.message);
    return rows;
  }
  return (refreshed ?? []) as TemplateRow[];
}
