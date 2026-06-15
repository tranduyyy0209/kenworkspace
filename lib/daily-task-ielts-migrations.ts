import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_DAILY_TASK_TEMPLATES,
  type DailyTaskDefaultSeed,
} from "@/lib/daily-task-defaults";
import { IELTS_SPEAKING_DAILY_TASK_ID } from "@/lib/daily-ielts-speaking-task";

type TemplateRow = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: boolean;
};

const IELTS_PART_LABELS: Record<string, string> = {
  ielts_reading_passage: "IELTS Reading",
  ielts_listening_part: "IELTS Listening",
  ielts_watch: "IELTS Writing",
  [IELTS_SPEAKING_DAILY_TASK_ID]: "IELTS Speaking",
};

const IELTS_PART_TARGETS: Record<string, number> = {
  ielts_reading_passage: 13,
  ielts_listening_part: 10,
};

const STALE_IELTS_LABELS = new Set([
  "IELTS Reading (full test)",
  "IELTS Listening (full test)",
  "IELTS Reading (1 Passage)",
  "IELTS Listening (1 Part)",
  "IELTS Reading (1 part)",
  "IELTS Listening (1 part)",
  "IELTS Speaking (1 question)",
  "IELTS Writing (150 words)",
  "IELTS lesson (1h watch)",
]);

/** Sync labels + target_count for milestone IELTS tasks. */
export async function migrateIeltsDailyTaskLabels(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  let next = rows;
  for (const row of next) {
    const label = IELTS_PART_LABELS[row.id];
    if (!label) continue;
    const expectedTarget = IELTS_PART_TARGETS[row.id];
    const needsLabel = row.label !== label;
    const needsTarget =
      expectedTarget != null && row.target_count !== expectedTarget;
    const needsHref =
      row.id === IELTS_SPEAKING_DAILY_TASK_ID && row.href !== "/ielts/speaking";
    const needsWritingHref = row.id === "ielts_watch" && row.href !== "/ielts/writing";
    if (!needsLabel && !needsTarget && !needsHref && !needsWritingHref) continue;

    const patch: Partial<TemplateRow> = {};
    if (needsLabel) patch.label = label;
    if (needsTarget && expectedTarget != null) patch.target_count = expectedTarget;
    if (needsHref) patch.href = "/ielts/speaking";
    if (needsWritingHref) patch.href = "/ielts/writing";

    await db
      .from("daily_task_templates")
      .update(patch)
      .eq("user_id", userId)
      .eq("id", row.id);

    next = next.map((r) => (r.id === row.id ? { ...r, ...patch } : r));
  }
  return next;
}

/** Insert speaking practice task for users who only have R/L/W. */
export async function ensureIeltsSpeakingPracticeTemplate(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  if (rows.some((r) => r.id === IELTS_SPEAKING_DAILY_TASK_ID)) {
    return migrateIeltsDailyTaskLabels(db, userId, rows);
  }

  const anchor =
    rows.find((r) => r.id === "ielts_watch") ??
    rows.find((r) => r.id === "ielts_listening_part");
  const insertAt = (anchor?.sort_order ?? 12) + 1;

  const { data: bumpRows } = await db
    .from("daily_task_templates")
    .select("id, sort_order")
    .eq("user_id", userId)
    .gte("sort_order", insertAt);

  for (const r of bumpRows ?? []) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
  }

  const seed = DEFAULT_DAILY_TASK_TEMPLATES.find(
    (t) => t.id === IELTS_SPEAKING_DAILY_TASK_ID,
  ) as DailyTaskDefaultSeed | undefined;

  await db.from("daily_task_templates").insert({
    user_id: userId,
    id: IELTS_SPEAKING_DAILY_TASK_ID,
    label: seed?.label ?? IELTS_PART_LABELS[IELTS_SPEAKING_DAILY_TASK_ID],
    href: "/ielts/speaking",
    sort_order: insertAt,
    target_count: 1,
    is_default: true,
  });

  const refreshed = await db
    .from("daily_task_templates")
    .select("id, label, href, sort_order, target_count, is_default")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });

  return migrateIeltsDailyTaskLabels(
    db,
    userId,
    (refreshed.data ?? []) as TemplateRow[],
  );
}
