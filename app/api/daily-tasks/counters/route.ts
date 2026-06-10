import { NextResponse } from "next/server";
import { syncCounterTaskCompletion } from "@/lib/daily-task-counter-completion";
import {
  reconcileDailyCounterCompletions,
  resolveCounterTaskThreshold,
} from "@/lib/daily-task-counter-tasks";
import { reconcileChessPuzzleDailyCounterFromAttempts } from "@/lib/chess/chess-puzzle-daily-counter";
import { resolveAppCalendarDate } from "@/lib/daily-task-date";
import { resolveIeltsGuestOrAuthUser } from "@/lib/resolve-ielts-guest-user";
import { reconcileIeltsWritingDailyCompletion } from "@/lib/daily-ielts-writing-task";
import {
  syncYoutubeLearnTaskCompletion,
  YOUTUBE_LEARN_TASK_ID,
} from "@/lib/daily-youtube-learn";
import { supabaseForUserData } from "@/lib/supabase-server";

function getLocalDate(req: Request, body?: { date?: string }): string {
  const fromBody = body?.date;
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("date");
  return resolveAppCalendarDate(fromBody ?? fromQuery);
}

/** GET /api/daily-tasks/counters?date=YYYY-MM-DD — today's counters for this user. */
export async function GET(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const today = getLocalDate(req);
  const db = supabaseForUserData();

  const { data: rows } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", user.id)
    .eq("counter_date", today);

  const counters: Record<string, number> = {};
  for (const r of rows ?? []) {
    counters[r.counter_key as string] = r.value as number;
  }

  await Promise.all([
    reconcileIeltsWritingDailyCompletion(db, user.id, today).catch(() => {}),
    reconcileDailyCounterCompletions(db, user.id, today).catch(() => {}),
    reconcileChessPuzzleDailyCounterFromAttempts(user.id, today).catch(() => {}),
    syncYoutubeLearnTaskCompletion(db, user.id, today).catch(() => {}),
  ]);

  // Re-read counters after reconciliation may have changed completion rows.
  const { data: rowsAfter } = await db
    .from("daily_task_counters")
    .select("counter_key, value")
    .eq("user_id", user.id)
    .eq("counter_date", today);

  const countersAfter: Record<string, number> = {};
  for (const r of rowsAfter ?? []) {
    countersAfter[r.counter_key as string] = r.value as number;
  }

  return NextResponse.json({ counters: countersAfter, date: today });
}

type CounterBody = {
  counterKey?: string;
  taskKey?: string;
  date?: string;
  threshold?: number;
  /** increment (+1), add (+delta), setMax (value = max(current, value)) */
  mode?: "increment" | "add" | "setMax";
  delta?: number;
  value?: number;
};

/**
 * POST /api/daily-tasks/counters
 * Body: { counterKey, taskKey, mode?, delta?, value?, date? }
 * Default mode: increment (+1).
 */
export async function POST(req: Request) {
  const user = await resolveIeltsGuestOrAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as CounterBody;
  const { counterKey, taskKey } = body;

  if (!counterKey || typeof counterKey !== "string" || counterKey.length > 50) {
    return NextResponse.json({ error: "Invalid counterKey" }, { status: 400 });
  }
  if (!taskKey || typeof taskKey !== "string" || taskKey.length > 100) {
    return NextResponse.json({ error: "Invalid taskKey" }, { status: 400 });
  }

  const today = getLocalDate(req, body);
  const db = supabaseForUserData();
  const threshold = await resolveCounterTaskThreshold(
    db,
    user.id,
    taskKey,
    body.threshold,
  );
  if (!threshold) {
    return NextResponse.json({ error: "No threshold configured for this task" }, { status: 400 });
  }

  const mode = body.mode ?? "increment";
  let value = 0;
  let rpcErr: { message: string } | null = null;

  if (mode === "setMax") {
    const v = typeof body.value === "number" && Number.isFinite(body.value) ? Math.floor(body.value) : 0;
    const { data, error } = await db.rpc("set_daily_task_counter_max", {
      p_user_id: user.id,
      p_date: today,
      p_key: counterKey,
      p_value: Math.max(0, v),
    });
    rpcErr = error;
    value = typeof data === "number" ? data : 0;
  } else if (mode === "add") {
    const delta =
      typeof body.delta === "number" && Number.isFinite(body.delta)
        ? Math.floor(body.delta)
        : 0;
    if (delta <= 0) {
      const { data: row } = await db
        .from("daily_task_counters")
        .select("value")
        .eq("user_id", user.id)
        .eq("counter_date", today)
        .eq("counter_key", counterKey)
        .maybeSingle();
      value = (row?.value as number) ?? 0;
    } else {
      const { data, error } = await db.rpc("add_daily_task_counter", {
        p_user_id: user.id,
        p_date: today,
        p_key: counterKey,
        p_delta: delta,
      });
      rpcErr = error;
      value = typeof data === "number" ? data : 0;
    }
  } else {
    const { data, error } = await db.rpc("increment_daily_task_counter", {
      p_user_id: user.id,
      p_date: today,
      p_key: counterKey,
    });
    rpcErr = error;
    value = typeof data === "number" ? data : 0;
  }

  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 500 });
  }

  const completed =
    taskKey === YOUTUBE_LEARN_TASK_ID
      ? await syncYoutubeLearnTaskCompletion(db, user.id, today)
      : await syncCounterTaskCompletion(
          db,
          user.id,
          today,
          taskKey,
          value,
          threshold,
        );

  return NextResponse.json({ value, completed, threshold });
}
