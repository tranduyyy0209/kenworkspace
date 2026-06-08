import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolvePublicAuthor } from "@/lib/ensure-ielts-public-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import {
  WRITING_CUSTOM_TEST_ID,
  writingCustomSetId,
} from "@/lib/custom-writing-ids";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

/** Public share data for a custom writing topic (prompts + owner progress if public). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const topicId = url.searchParams.get("topicId")?.trim() ?? "";
  const username = url.searchParams.get("username")?.trim() ?? "";

  if (!topicId) {
    return NextResponse.json({ error: "topicId required" }, { status: 400 });
  }

  try {
    const supabase = getSupabase();
    const { data: topic, error: topicErr } = await supabase
      .from("writing_topics")
      .select("id,name,is_public")
      .eq("id", topicId)
      .maybeSingle();
    if (topicErr) throw topicErr;
    if (!topic) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }
    if (topic.is_public === false) {
      return NextResponse.json({ error: "Not public" }, { status: 403 });
    }

    const { data: prompts, error: pErr } = await supabase
      .from("writing_prompts")
      .select("id,task,prompt_text,image_url,sort_order")
      .eq("topic_id", topicId)
      .order("task")
      .order("sort_order");
    if (pErr) throw pErr;

    const setId = writingCustomSetId(topicId);
    let progress: {
      task1Html: string;
      task2Html: string;
      feedback: unknown;
      username: string | null;
    } | null = null;

    const db = supabaseForUserData();
    let q = db
      .from("writing_progress")
      .select("task1_html,task2_html,feedback,is_public,user_id")
      .eq("set_id", setId)
      .eq("test_id", WRITING_CUSTOM_TEST_ID)
      .eq("is_public", true);

    if (username) {
      const author = await resolvePublicAuthor(db, username);
      if (author) q = q.eq("user_id", author.id);
    }

    const { data: rows, error: progErr } = await q
      .order("updated_at", { ascending: false })
      .limit(1);
    if (progErr) throw progErr;

    const row = rows?.[0];
    if (row) {
      let un: string | null = null;
      if (row.user_id) {
        const { data: userRow } = await db
          .from("auth_users")
          .select("username")
          .eq("id", row.user_id)
          .maybeSingle();
        un = userRow?.username ?? null;
      }
      progress = {
        task1Html: row.task1_html ?? "",
        task2Html: row.task2_html ?? "",
        feedback: row.feedback ?? {},
        username: un,
      };
    }

    const viewer = await getAuthUser(req);

    return NextResponse.json({
      title: topic.name,
      topicId,
      prompts: prompts ?? [],
      progress,
      isOwner: false,
      viewerUsername: viewer?.username ?? null,
    });
  } catch (e) {
    console.error("writing custom-share GET", e);
    return NextResponse.json({ error: "Failed to load share" }, { status: 500 });
  }
}
