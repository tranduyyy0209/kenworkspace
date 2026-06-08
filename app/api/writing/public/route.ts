import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getAuthUser } from "@/lib/get-auth-user";
import { syncIeltsWritingWordsDailyCounter } from "@/lib/daily-ielts-writing-task";
import { resolvePublicAuthor } from "@/lib/ensure-ielts-public-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { countWordsFromHtml } from "@/lib/diary-stats";
import {
  isWritingCustomSetId,
  writingCustomTopicIdFromSetId,
} from "@/lib/custom-writing-ids";
import { computeWritingTasksBitmask } from "@/lib/writing-progress";

const SELECT_COLS =
  "user_id,set_id,test_id,task1_html,task2_html,tasks_completed,feedback,updated_at";

function getContentSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

function hasDraft(task1: string, task2: string) {
  return countWordsFromHtml(task1) > 0 || countWordsFromHtml(task2) > 0;
}

/** List or fetch shared IELTS writing — no login (link = access, like Drive share). */
export async function GET(req: Request) {
  const viewer = await getAuthUser(req);

  const url = new URL(req.url);
  const username = url.searchParams.get("username")?.trim() ?? "";
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";

  const db = supabaseForUserData();

  try {
    if (username && setId && testId) {
      const author = await resolvePublicAuthor(db, username);
      if (!author) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      const { data: row, error } = await db
        .from("writing_progress")
        .select(SELECT_COLS)
        .eq("user_id", author.id)
        .eq("set_id", setId)
        .eq("test_id", testId)
        .maybeSingle();
      if (error) throw error;
      if (!row || !hasDraft(row.task1_html ?? "", row.task2_html ?? "")) {
        return NextResponse.json(
          { error: "Writing not found or not public" },
          { status: 404 },
        );
      }

      const base = {
        username: author.username,
        userId: author.id,
        setId: row.set_id,
        testId: row.test_id,
        task1Html: row.task1_html ?? "",
        task2Html: row.task2_html ?? "",
        tasksCompleted: row.tasks_completed ?? 0,
        feedback:
          row.feedback &&
          typeof row.feedback === "object" &&
          !Array.isArray(row.feedback)
            ? row.feedback
            : {},
        updatedAt: row.updated_at,
        isOwner: viewer != null && author.id === viewer.id,
      };

      if (!isWritingCustomSetId(setId)) {
        return NextResponse.json(base);
      }

      const topicId = writingCustomTopicIdFromSetId(setId);
      if (!topicId) {
        return NextResponse.json(base);
      }

      const contentDb = getContentSupabase();
      const { data: topic } = await contentDb
        .from("writing_topics")
        .select("id,name,is_public")
        .eq("id", topicId)
        .maybeSingle();
      if (topic?.is_public === false) {
        return NextResponse.json(
          { error: "Writing not found or not public" },
          { status: 404 },
        );
      }

      const { data: prompts } = await contentDb
        .from("writing_prompts")
        .select("id,task,prompt_text,image_url,sort_order")
        .eq("topic_id", topicId)
        .order("task")
        .order("sort_order");

      return NextResponse.json({
        ...base,
        customTopic: {
          title: topic?.name ?? "",
          topicId,
          prompts: prompts ?? [],
        },
      });
    }

    const { data: rows, error } = await db
      .from("writing_progress")
      .select(SELECT_COLS)
      .order("updated_at", { ascending: false })
      .limit(80);
    if (error) throw error;

    type Row = {
      user_id: string;
      set_id: string;
      test_id: string;
      task1_html: string | null;
      task2_html: string | null;
      tasks_completed: number | null;
      updated_at: string;
    };

    const draftRows = ((rows ?? []) as Row[]).filter((r) =>
      hasDraft(r.task1_html ?? "", r.task2_html ?? ""),
    );
    const userIds = [...new Set(draftRows.map((r) => r.user_id))];
    const names = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: users, error: usersErr } = await db
        .from("auth_users")
        .select("id, username")
        .in("id", userIds);
      if (usersErr) throw usersErr;
      for (const u of users ?? []) {
        names.set(String(u.id), String(u.username ?? ""));
      }
    }

    const list = draftRows
      .map((r) => ({
        username: names.get(r.user_id) ?? "",
        setId: r.set_id,
        testId: r.test_id,
        tasksCompleted: r.tasks_completed ?? 0,
        updatedAt: r.updated_at,
      }))
      .filter((r) => r.username);

    return NextResponse.json(list);
  } catch (e) {
    console.error("writing public GET", e);
    return NextResponse.json(
      { error: "Failed to load public writing" },
      { status: 500 },
    );
  }
}

/** Save IELTS writing by share link — no login (tutor edits student's draft). */
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const username =
      typeof body?.username === "string" ? body.username.trim() : "";
    const setId = typeof body?.setId === "string" ? body.setId.trim() : "";
    const testId = typeof body?.testId === "string" ? body.testId.trim() : "";
    if (!username || !setId || !testId) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const task1Html = typeof body?.task1Html === "string" ? body.task1Html : "";
    const task2Html = typeof body?.task2Html === "string" ? body.task2Html : "";
    const highlights = Array.isArray(body?.highlights) ? body.highlights : [];

    const db = supabaseForUserData();
    const author = await resolvePublicAuthor(db, username);
    if (!author) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const tasksCompleted = computeWritingTasksBitmask(task1Html, task2Html);
    const now = new Date().toISOString();

    const { error } = await db.from("writing_progress").upsert(
      {
        user_id: author.id,
        set_id: setId,
        test_id: testId,
        task1_html: task1Html,
        task2_html: task2Html,
        tasks_completed: tasksCompleted,
        highlights,
        is_public: true,
        updated_at: now,
      },
      { onConflict: "user_id,set_id,test_id" },
    );
    if (error) throw error;

    const daily = await syncIeltsWritingWordsDailyCounter(db, author.id);

    return NextResponse.json({
      ok: true,
      updatedAt: now,
      dailyWritingWords: daily?.value ?? null,
      dailyWritingCompleted: daily?.completed ?? false,
    });
  } catch (e) {
    console.error("writing public PUT", e);
    return NextResponse.json(
      { error: "Failed to save writing" },
      { status: 500 },
    );
  }
}
