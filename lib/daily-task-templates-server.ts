import { ensureIeltsSpeakingPracticeTemplate } from "@/lib/daily-task-ielts-migrations";
import {
  CHESS_PUZZLES_DAILY_TARGET,
  CHESS_ANALYSIS_DAILY_LABEL,
  CHESS_ANALYSIS_DAILY_TARGET,
  CHESS_ANALYSIS_DAILY_TASK_ID,
  DEFAULT_DAILY_TASK_TEMPLATES,
} from "@/lib/daily-task-defaults";
import { RETIRED_DAILY_TASK_IDS } from "@/lib/daily-task-groups";
import {
  FOOTBALL_READ_DAILY_LABEL,
  FOOTBALL_READ_DAILY_TARGET,
  FOOTBALL_READ_TASK_ID,
} from "@/lib/daily-football-read";
import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";
import {
  VNEXPRESS_READ_DAILY_LABEL,
  VNEXPRESS_READ_DAILY_TARGET,
  VNEXPRESS_READ_TASK_ID,
} from "@/lib/daily-vnexpress-read";
import { normalizeDailyTaskHref } from "@/lib/daily-task-href";
import { supabaseForUserData } from "@/lib/supabase-server";

type TemplateRow = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: boolean;
  group_name?: string | null;
};

export type DailyTaskTemplateClient = {
  id: string;
  label: string;
  href: string;
  sortOrder: number;
  targetCount: number | null;
  isDefault: boolean;
  groupName: string | null;
};

function toClient(row: TemplateRow): DailyTaskTemplateClient {
  return {
    id: row.id,
    label: row.label,
    href: normalizeDailyTaskHref(row.href),
    sortOrder: row.sort_order,
    targetCount: row.target_count,
    isDefault: row.is_default,
    groupName: row.group_name?.trim() || null,
  };
}

async function fetchUserTemplates(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<TemplateRow[]> {
  const { data } = await db
    .from("daily_task_templates")
    .select("*")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  return (data ?? []) as TemplateRow[];
}

/** Insert "Game analysis" right after "Solve puzzles" for existing users. */
async function ensureChessAnalysisTemplate(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  const existing = rows.find((r) => r.id === CHESS_ANALYSIS_DAILY_TASK_ID);
  if (existing) {
    // 2026-12-14: target lowered 3 → 2 → 1 game; update rows still on an old default.
    if (existing.target_count == null || [2, 3].includes(existing.target_count)) {
      await db
        .from("daily_task_templates")
        .update({ target_count: CHESS_ANALYSIS_DAILY_TARGET })
        .eq("user_id", userId)
        .eq("id", CHESS_ANALYSIS_DAILY_TASK_ID);
      return rows.map((r) =>
        r.id === CHESS_ANALYSIS_DAILY_TASK_ID
          ? { ...r, target_count: CHESS_ANALYSIS_DAILY_TARGET }
          : r,
      );
    }
    return rows;
  }
  const anchor =
    rows.find((r) => r.id === "chess_puzzles_15") ??
    rows.find((r) => r.id === "chess_learn_chapter");
  const insertAt = (anchor?.sort_order ?? 9) + 1;

  for (const r of rows.filter((row) => row.sort_order >= insertAt)) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
  }
  await db.from("daily_task_templates").insert({
    user_id: userId,
    id: CHESS_ANALYSIS_DAILY_TASK_ID,
    label: CHESS_ANALYSIS_DAILY_LABEL,
    href: "/chess/analysis",
    sort_order: insertAt,
    target_count: CHESS_ANALYSIS_DAILY_TARGET,
    is_default: true,
  });
  return fetchUserTemplates(db, userId);
}

/** Solve puzzles: rows still on the old default (10) move to the current one (5). */
async function syncChessPuzzlesTarget(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  const row = rows.find((r) => r.id === "chess_puzzles_15");
  if (!row || row.target_count !== 10) return rows;
  await db
    .from("daily_task_templates")
    .update({ target_count: CHESS_PUZZLES_DAILY_TARGET })
    .eq("user_id", userId)
    .eq("id", "chess_puzzles_15");
  return rows.map((r) => (r.id === "chess_puzzles_15" ? { ...r, target_count: CHESS_PUZZLES_DAILY_TARGET } : r));
}

/** VnExpress International reading: first, just before Football. */
export async function ensureVnexpressReadTemplate(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  if (rows.some((r) => r.id === VNEXPRESS_READ_TASK_ID)) return rows;
  const anchor = rows.find((r) => r.id === FOOTBALL_READ_TASK_ID);
  const insertAt = anchor?.sort_order ?? 0;
  for (const r of rows.filter((row) => row.sort_order >= insertAt)) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
  }
  await db.from("daily_task_templates").insert({
    user_id: userId,
    id: VNEXPRESS_READ_TASK_ID,
    label: VNEXPRESS_READ_DAILY_LABEL,
    href: dailyNewsHubHref("vnexpress"),
    sort_order: insertAt,
    target_count: VNEXPRESS_READ_DAILY_TARGET,
    is_default: true,
  });
  return fetchUserTemplates(db, userId);
}

/** Football reading (bongda.com.vn in English), right after VnExpress. */
async function ensureFootballReadTemplate(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  rows: TemplateRow[],
): Promise<TemplateRow[]> {
  if (rows.some((r) => r.id === FOOTBALL_READ_TASK_ID)) return rows;
  const anchor = rows.find((r) => r.id === VNEXPRESS_READ_TASK_ID);
  const insertAt = (anchor?.sort_order ?? -1) + 1;
  for (const r of rows.filter((row) => row.sort_order >= insertAt)) {
    await db
      .from("daily_task_templates")
      .update({ sort_order: r.sort_order + 1 })
      .eq("user_id", userId)
      .eq("id", r.id);
  }
  await db.from("daily_task_templates").insert({
    user_id: userId,
    id: FOOTBALL_READ_TASK_ID,
    label: FOOTBALL_READ_DAILY_LABEL,
    href: dailyNewsHubHref("bongda"),
    sort_order: insertAt,
    target_count: FOOTBALL_READ_DAILY_TARGET,
    is_default: true,
  });
  return fetchUserTemplates(db, userId);
}

/** Fast path — SELECT + seed-if-empty + light IELTS speaking ensure. */
export async function listDailyTaskTemplatesFast(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<DailyTaskTemplateClient[]> {
  let rows = await fetchUserTemplates(db, userId);
  if (rows.length === 0) {
    const seeds = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => ({ ...t, user_id: userId }));
    await db.from("daily_task_templates").insert(seeds);
    rows = await fetchUserTemplates(db, userId);
  }
  const retired = rows.filter((row) =>
    (RETIRED_DAILY_TASK_IDS as readonly string[]).includes(row.id),
  );
  if (retired.length > 0) {
    await db
      .from("daily_task_templates")
      .delete()
      .eq("user_id", userId)
      .in("id", [...RETIRED_DAILY_TASK_IDS]);
    rows = rows.filter(
      (row) => !(RETIRED_DAILY_TASK_IDS as readonly string[]).includes(row.id),
    );
  }
  rows = await ensureChessAnalysisTemplate(db, userId, rows);
  rows = await syncChessPuzzlesTarget(db, userId, rows);
  rows = await ensureFootballReadTemplate(db, userId, rows);
  rows = await ensureVnexpressReadTemplate(db, userId, rows);
  const withIelts = await ensureIeltsSpeakingPracticeTemplate(db, userId, rows);
  return withIelts.map((r) => toClient(r));
}
