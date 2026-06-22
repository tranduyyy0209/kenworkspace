import { ensureIeltsSpeakingPracticeTemplate } from "@/lib/daily-task-ielts-migrations";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";
import { RETIRED_DAILY_TASK_IDS } from "@/lib/daily-task-groups";
import { normalizeDailyTaskHref } from "@/lib/daily-task-href";
import { supabaseForUserData } from "@/lib/supabase-server";

type TemplateRow = {
  id: string;
  label: string;
  href: string;
  sort_order: number;
  target_count: number | null;
  is_default: boolean;
};

export type DailyTaskTemplateClient = {
  id: string;
  label: string;
  href: string;
  sortOrder: number;
  targetCount: number | null;
  isDefault: boolean;
};

function toClient(row: TemplateRow): DailyTaskTemplateClient {
  return {
    id: row.id,
    label: row.label,
    href: normalizeDailyTaskHref(row.href),
    sortOrder: row.sort_order,
    targetCount: row.target_count,
    isDefault: row.is_default,
  };
}

async function fetchUserTemplates(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
): Promise<TemplateRow[]> {
  const { data } = await db
    .from("daily_task_templates")
    .select("id, label, href, sort_order, target_count, is_default")
    .eq("user_id", userId)
    .order("sort_order", { ascending: true });
  return (data ?? []) as TemplateRow[];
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
  const withIelts = await ensureIeltsSpeakingPracticeTemplate(db, userId, rows);
  return withIelts.map((r) => toClient(r));
}
