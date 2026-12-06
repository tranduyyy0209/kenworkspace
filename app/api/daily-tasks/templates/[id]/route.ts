import { NextResponse } from "next/server";
import { resolveAppCalendarDate } from "@/lib/daily-task-date";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { normalizeDailyTaskHref } from "@/lib/daily-task-href";
import { DAILY_TASK_HREF_EDITABLE_IDS, isOtherDailyTaskId } from "@/lib/daily-task-groups";

type Ctx = { params: Promise<{ id: string }> };

/** Server-side mirror of the client COUNTER_TASKS map — needed when we
 *  re-evaluate completion after a target_count change. Keep in sync with
 *  components/daily-tasks/daily-tasks-auto-detect.ts. */
const COUNTER_KEY_FOR_TASK: Record<string, string> = {
  read_vnexpress: "vnexpress_read",
  read_football: "football_read",
  vocab_10: "vocab_ai",
  vocab_practice_daily: "vocab_practice",
  chess_puzzles_15: "chess",
  chess_game_analysis: "chess_analysis",
  diary_write: "diary_words",
  ielts_watch: "ielts_writing_words",
};

/** PATCH — update label, target_count, sort_order; href only for manual_* rows. */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const body = await req.json().catch(() => ({}));
  const update: Record<string, unknown> = {};

  if (typeof body.label === "string") {
    const label = body.label.trim();
    if (!label || label.length > 100) {
      return NextResponse.json({ error: "Invalid label" }, { status: 400 });
    }
    update.label = label;
  }

  let newTargetCount: number | null | undefined;
  if ("targetCount" in body) {
    const v = body.targetCount;
    if (v === null) {
      update.target_count = null;
      newTargetCount = null;
    } else if (typeof v === "number" && Number.isFinite(v) && v > 0) {
      update.target_count = Math.floor(v);
      newTargetCount = Math.floor(v);
    } else {
      return NextResponse.json({ error: "Invalid targetCount" }, { status: 400 });
    }
  }

  const clientDate = resolveAppCalendarDate(
    typeof body.clientDate === "string" ? body.clientDate : null,
  );

  if ("sortOrder" in body) {
    const v = body.sortOrder;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      return NextResponse.json({ error: "Invalid sortOrder" }, { status: 400 });
    }
    update.sort_order = Math.floor(v);
  }

  if ("href" in body) {
    if (!id.startsWith("manual_") && !DAILY_TASK_HREF_EDITABLE_IDS.has(id)) {
      return NextResponse.json({ error: "href is only editable on custom tasks" }, { status: 400 });
    }
    update.href =
      typeof body.href === "string" && body.href.trim()
        ? normalizeDailyTaskHref(body.href)
        : "/";
  }

  if ("groupName" in body) {
    if (!isOtherDailyTaskId(id)) {
      return NextResponse.json(
        { error: "Built-in grouped tasks (Reading/IELTS/Vocab/Chess) can't change group" },
        { status: 400 },
      );
    }
    const g = typeof body.groupName === "string" ? body.groupName.trim().slice(0, 40) : "";
    update.group_name = g || null;
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "No fields to update" }, { status: 400 });
  }

  const db = supabaseForUserData();
  const { error } = await db
    .from("daily_task_templates")
    .update(update)
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ── Re-evaluate completion when target_count changed ──────────────────
  // If the target moved past the current counter value, drop today's tick
  // (only if it was auto-detected — preserve manual ticks). If the target
  // moved at or below the counter, ensure the task is ticked.
  // No-op for non-counter tasks.
  let recomputed: { ticked: boolean; counter: number } | null = null;
  // Custom tasks with a target use their own id as the counter key.
  const counterKeyForTask =
    COUNTER_KEY_FOR_TASK[id] ?? (id.startsWith("manual_") ? id : undefined);
  if (newTargetCount !== undefined && counterKeyForTask) {
    const counterKey = counterKeyForTask;
    const { data: counterRow } = await db
      .from("daily_task_counters")
      .select("value")
      .eq("user_id", user.id)
      .eq("counter_date", clientDate)
      .eq("counter_key", counterKey)
      .maybeSingle();
    const counter = counterRow?.value ?? 0;

    if (newTargetCount != null && counter >= newTargetCount) {
      await db.from("daily_tasks").upsert(
        {
          user_id: user.id,
          task_date: clientDate,
          task_key: id,
          completed_at: new Date().toISOString(),
          auto_detected: true,
        },
        { onConflict: "user_id,task_date,task_key", ignoreDuplicates: false },
      );
      recomputed = { ticked: true, counter };
    } else {
      // Only drop auto-detected ticks; leave manual ticks alone — except on
      // custom counted tasks, where the counter is the only source of "done".
      let del = db
        .from("daily_tasks")
        .delete()
        .eq("user_id", user.id)
        .eq("task_date", clientDate)
        .eq("task_key", id);
      if (!(id.startsWith("manual_") && newTargetCount != null)) {
        del = del.eq("auto_detected", true);
      }
      await del;
      recomputed = { ticked: false, counter };
    }
  }

  return NextResponse.json({ ok: true, recomputed });
}

/** DELETE — remove a template. Allowed for both default and manual rows
 *  (user can always restore defaults via POST /reset). Also clears today's
 *  completion row for this task so the day-complete count stays consistent. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!id || id.length > 100) {
    return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  }

  const db = supabaseForUserData();
  const { error } = await db
    .from("daily_task_templates")
    .delete()
    .eq("user_id", user.id)
    .eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
