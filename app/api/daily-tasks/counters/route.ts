import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { IELTS_WRITING_DAILY_TARGET_WORDS } from "@/lib/daily-ielts-writing-task";
import { supabaseForUserData } from "@/lib/supabase-server";

function getLocalDate(req: Request, body?: { date?: string }): string {
  const fromBody = body?.date;
  if (fromBody && /^\d{4}-\d{2}-\d{2}$/.test(fromBody)) return fromBody;
  const url = new URL(req.url);
  const fromQuery = url.searchParams.get("date");
  if (fromQuery && /^\d{4}-\d{2}-\d{2}$/.test(fromQuery)) return fromQuery;
  return new Date().toISOString().slice(0, 10);
}

async function resolveThreshold(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  taskKey: string,
  fallback?: number | null,
): Promise<number | null> {
  const { data: tmpl } = await db
    .from("daily_task_templates")
    .select("target_count")
    .eq("user_id", userId)
    .eq("id", taskKey)
    .maybeSingle();

  const fromDb = tmpl?.target_count;
  if (typeof fromDb === "number" && fromDb > 0) {
    if (
      taskKey === "ielts_watch" &&
      fromDb > IELTS_WRITING_DAILY_TARGET_WORDS
    ) {
      return IELTS_WRITING_DAILY_TARGET_WORDS;
    }
    return fromDb;
  }
  if (typeof fallback === "number" && Number.isFinite(fallback) && fallback > 0) {
    return fallback;
  }
  return null;
}

async function maybeCompleteTask(
  db: ReturnType<typeof supabaseForUserData>,
  userId: string,
  today: string,
  taskKey: string,
  value: number,
  threshold: number,
): Promise<boolean> {
  if (value < threshold) return false;
  const { error } = await db.from("daily_tasks").upsert(
    {
      user_id: userId,
      task_date: today,
      task_key: taskKey,
      completed_at: new Date().toISOString(),
      auto_detected: true,
    },
    { onConflict: "user_id,task_date,task_key", ignoreDuplicates: false },
  );
  return !error;
}

/** GET /api/daily-tasks/counters?date=YYYY-MM-DD — today's counters for this user. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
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

  return NextResponse.json({ counters, date: today });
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
  const user = await getAuthUser(req);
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
  const threshold = await resolveThreshold(db, user.id, taskKey, body.threshold);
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

  const completed = await maybeCompleteTask(db, user.id, today, taskKey, value, threshold);

  return NextResponse.json({ value, completed, threshold });
}
