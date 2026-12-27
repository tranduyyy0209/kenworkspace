import type { SupabaseClient } from "@supabase/supabase-js";
import {
  DEFAULT_DAILY_TASK_TEMPLATES,
  type DailyTaskDefaultSeed,
} from "@/lib/daily-task-defaults";
import { IELTS_SPEAKING_DAILY_TASK_ID } from "@/lib/daily-ielts-speaking-task";
import {
  IELTS_MISTAKE_LOG_DAILY_LABEL,
  IELTS_MISTAKE_LOG_DAILY_TARGET,
  IELTS_MISTAKE_LOG_DAILY_TASK_ID,
  IELTS_MISTAKE_LOG_HREF,
} from "@/lib/daily-ielts-mistake-log-task";

import {
  SPEAKING_REDO_DAILY_LABEL,
  SPEAKING_REDO_DAILY_TASK_ID,
  SPEAKING_REDO_HREF,
} from "@/lib/speaking-mistakes/shared";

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

/** Sync labels/hrefs for IELTS tasks, and target_count to 1: since 2026-12-16 each
 *  IELTS task is a single tick, done from IELTS → Progress. */
async function migrateIeltsDailyTaskLabels(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  let next = rows;
  for (const row of next) {
    const label = IELTS_PART_LABELS[row.id];
    if (!label) continue;
    const needsLabel = row.label !== label;
    const needsHref =
      row.id === IELTS_SPEAKING_DAILY_TASK_ID && row.href !== "/ielts/speaking";
    const needsWritingHref = row.id === "ielts_watch" && row.href !== "/ielts/writing";
    const needsSingleTick = row.target_count !== 1;
    if (!needsLabel && !needsHref && !needsWritingHref && !needsSingleTick) continue;

    const patch: Partial<TemplateRow> = {};
    if (needsSingleTick) patch.target_count = 1;
    if (needsLabel) patch.label = label;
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

/** Insert the Mistake log task right before IELTS Reading for existing users (2026-12-16). */
async function ensureIeltsMistakeLogTemplate(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  const existing = rows.find((r) => r.id === IELTS_MISTAKE_LOG_DAILY_TASK_ID);
  if (existing) {
    // One per Today tile; the number changes when a tile is added.
    if (existing.target_count === IELTS_MISTAKE_LOG_DAILY_TARGET) return rows;
    await db
      .from("daily_task_templates")
      .update({ target_count: IELTS_MISTAKE_LOG_DAILY_TARGET })
      .eq("user_id", userId)
      .eq("id", IELTS_MISTAKE_LOG_DAILY_TASK_ID);
    return rows.map((r) =>
      r.id === IELTS_MISTAKE_LOG_DAILY_TASK_ID ? { ...r, target_count: IELTS_MISTAKE_LOG_DAILY_TARGET } : r,
    );
  }
  const anchor =
    rows.find((r) => r.id === "ielts_reading_passage") ??
    rows.find((r) => r.id === "ielts_listening_part");
  const insertAt = anchor?.sort_order ?? 2;
  for (const r of rows.filter((row) => row.sort_order >= insertAt)) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
  }
  await db.from("daily_task_templates").insert({
    user_id: userId,
    id: IELTS_MISTAKE_LOG_DAILY_TASK_ID,
    label: IELTS_MISTAKE_LOG_DAILY_LABEL,
    href: IELTS_MISTAKE_LOG_HREF,
    sort_order: insertAt,
    target_count: IELTS_MISTAKE_LOG_DAILY_TARGET,
    is_default: true,
  });
  const refreshed = await db
    .from("daily_task_templates")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  return (refreshed.data ?? []) as TemplateRow[];
}

/** Insert "Speaking: say it again" right after IELTS Speaking for existing users (2026-12-27). */
export async function ensureSpeakingRedoTemplate(
  db: SupabaseClient,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  if (rows.some((r) => r.id === SPEAKING_REDO_DAILY_TASK_ID)) return rows;
  const anchor = rows.find((r) => r.id === IELTS_SPEAKING_DAILY_TASK_ID);
  if (!anchor) return rows;
  const row: TemplateRow = {
    id: SPEAKING_REDO_DAILY_TASK_ID,
    label: SPEAKING_REDO_DAILY_LABEL,
    href: SPEAKING_REDO_HREF,
    sort_order: anchor.sort_order + 1,
    target_count: 1,
    is_default: true,
  };
  // Added first: when another tab got there before, nothing else is moved.
  const { error } = await db.from("daily_task_templates").insert({ user_id: userId, ...row });
  if (error) {
    if (error.code !== "23505") console.error("speaking redo task", error);
    return rows;
  }
  const later = rows.filter((r) => r.sort_order > anchor.sort_order);
  await Promise.all(
    later.map((r) =>
      db
        .from("daily_task_templates")
        .update({ sort_order: r.sort_order + 1 })
        .eq("user_id", userId)
        .eq("id", r.id),
    ),
  );
  return [
    ...rows.map((r) => (r.sort_order > anchor.sort_order ? { ...r, sort_order: r.sort_order + 1 } : r)),
    row,
  ].sort((a, b) => a.sort_order - b.sort_order);
}

/** Insert speaking practice (and the Mistake log) for users who only have R/L/W. */
export async function ensureIeltsSpeakingPracticeTemplate(
  db: SupabaseClient,
  userId: string,
  inputRows: TemplateRow[],
): Promise<TemplateRow[]> {
  const rows = await ensureIeltsMistakeLogTemplate(db, userId, inputRows);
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
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });

  return migrateIeltsDailyTaskLabels(
    db,
    userId,
    (refreshed.data ?? []) as TemplateRow[],
  );
}
