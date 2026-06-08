import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { syncIeltsWritingWordsDailyCounter } from "@/lib/daily-ielts-writing-task";
import { computeWritingTasksBitmask } from "@/lib/writing-progress";
import { supabaseForUserData } from "@/lib/supabase-server";

const SELECT_COLS =
  "set_id,test_id,task1_html,task2_html,tasks_completed,highlights,is_public,feedback,updated_at";

function mapApiRow(r: {
  set_id: string;
  test_id: string;
  task1_html: string | null;
  task2_html: string | null;
  tasks_completed: number | null;
  highlights: unknown;
  is_public: boolean | null;
  feedback?: unknown;
  updated_at: string;
}) {
  return {
    setId: r.set_id,
    testId: r.test_id,
    task1Html: r.task1_html ?? "",
    task2Html: r.task2_html ?? "",
    tasksCompleted: r.tasks_completed ?? 0,
    highlights: Array.isArray(r.highlights) ? r.highlights : [],
    isPublic: r.is_public !== false,
    feedback:
      r.feedback && typeof r.feedback === "object" && !Array.isArray(r.feedback)
        ? r.feedback
        : {},
    updatedAt: r.updated_at,
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json([]);
  }
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId");
  const testId = url.searchParams.get("testId");
  const db = supabaseForUserData();
  try {
    let q = db
      .from("writing_progress")
      .select(SELECT_COLS)
      .eq("user_id", user.id);
    if (setId && testId) {
      q = q.eq("set_id", setId).eq("test_id", testId);
    }
    const { data, error } = await q.order("updated_at", { ascending: false });
    if (error) throw error;
    const list = (data ?? []).map(mapApiRow);
    if (setId && testId) {
      return NextResponse.json(list[0] ?? null);
    }
    return NextResponse.json(list);
  } catch (e) {
    console.error("writing progress GET", e);
    return NextResponse.json({ error: "Failed to load progress" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const setId = body?.setId;
    const testId = body?.testId;
    if (typeof setId !== "string" || typeof testId !== "string") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    const task1Html = typeof body?.task1Html === "string" ? body.task1Html : "";
    const task2Html = typeof body?.task2Html === "string" ? body.task2Html : "";
    const highlights = Array.isArray(body?.highlights) ? body.highlights : [];
    const tasksCompleted = computeWritingTasksBitmask(task1Html, task2Html);
    const now = new Date().toISOString();
    const feedback =
      body?.feedback &&
      typeof body.feedback === "object" &&
      !Array.isArray(body.feedback)
        ? body.feedback
        : undefined;
    const isPublic =
      typeof body?.isPublic === "boolean" ? body.isPublic : true;

    const db = supabaseForUserData();

    const row: Record<string, unknown> = {
      user_id: user.id,
      set_id: setId,
      test_id: testId,
      task1_html: task1Html,
      task2_html: task2Html,
      tasks_completed: tasksCompleted,
      highlights,
      is_public: isPublic,
      updated_at: now,
    };
    if (feedback !== undefined) row.feedback = feedback;

    const { error } = await db.from("writing_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (error) throw error;

    const daily = await syncIeltsWritingWordsDailyCounter(db, user.id);
    return NextResponse.json({
      ok: true,
      updatedAt: now,
      dailyWritingWords: daily?.value ?? null,
      dailyWritingCompleted: daily?.completed ?? false,
    });
  } catch (e) {
    console.error("writing progress PUT", e);
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
