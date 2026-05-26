import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { countWordsFromHtml } from "@/lib/diary-stats";

const SELECT_COLS =
  "user_id,set_id,test_id,task1_html,task2_html,tasks_completed,updated_at";

function hasDraft(task1: string, task2: string) {
  return countWordsFromHtml(task1) > 0 || countWordsFromHtml(task2) > 0;
}

/** List or fetch public IELTS writing (requires login). */
export async function GET(req: Request) {
  const viewer = await getAuthUser(req);
  if (!viewer) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const username = url.searchParams.get("username")?.trim() ?? "";
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";

  const db = supabaseForUserData();

  try {
    if (username && setId && testId) {
      const { data: author, error: authorErr } = await db
        .from("auth_users")
        .select("id, username")
        .eq("username", username)
        .maybeSingle();
      if (authorErr) throw authorErr;
      if (!author) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      const { data: row, error } = await db
        .from("writing_progress")
        .select(SELECT_COLS)
        .eq("user_id", author.id)
        .eq("set_id", setId)
        .eq("test_id", testId)
        .eq("is_public", true)
        .maybeSingle();
      if (error) throw error;
      if (!row || !hasDraft(row.task1_html ?? "", row.task2_html ?? "")) {
        return NextResponse.json(
          { error: "Writing not found or not public" },
          { status: 404 },
        );
      }

      return NextResponse.json({
        username: author.username,
        userId: author.id,
        setId: row.set_id,
        testId: row.test_id,
        task1Html: row.task1_html ?? "",
        task2Html: row.task2_html ?? "",
        tasksCompleted: row.tasks_completed ?? 0,
        updatedAt: row.updated_at,
        isOwner: author.id === viewer.id,
      });
    }

    const { data: rows, error } = await db
      .from("writing_progress")
      .select(SELECT_COLS)
      .eq("is_public", true)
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
