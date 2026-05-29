import { NextResponse } from "next/server";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Batch recording progress for all questions in a custom speaking topic. */
export async function GET(req: Request) {
  const topicId = new URL(req.url).searchParams.get("topicId")?.trim() ?? "";
  if (!topicId) {
    return NextResponse.json({ error: "topicId required" }, { status: 400 });
  }

  const db = supabaseForUserData();

  const { data: questionRows, error: qErr } = await db
    .from("ielts_questions")
    .select("id,part,text,created_at")
    .eq("topic_id", topicId)
    .order("created_at", { ascending: true });

  if (qErr) throw qErr;

  const questions = (questionRows ?? []).map((r) => ({
    id: r.id as string,
    part: String(r.part),
    text: String(r.text),
  }));

  const ids = questions.map((q) => q.id);
  if (ids.length === 0) {
    return NextResponse.json({ topicId, questions: [], byQuestionId: {} });
  }

  const [practiceRes, sharesRes] = await Promise.all([
    db.from("ielts_practice").select("question_id,draft,meta").in("question_id", ids),
    db
      .from("ielts_speaking_shares")
      .select("question_id,share_id,audio_path")
      .in("question_id", ids)
      .eq("is_public", true),
  ]);

  if (practiceRes.error) throw practiceRes.error;
  if (sharesRes.error) throw sharesRes.error;

  const byQuestionId: Record<
    string,
    { draft: string; shareId?: string; hasRecording: boolean }
  > = {};

  for (const id of ids) {
    byQuestionId[id] = { draft: "", hasRecording: false };
  }

  for (const row of practiceRes.data ?? []) {
    const meta =
      row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
        ? (row.meta as { shareId?: string; lastAudioPath?: string })
        : {};
    byQuestionId[row.question_id] = {
      draft: typeof row.draft === "string" ? row.draft : "",
      shareId: meta.shareId,
      hasRecording: Boolean(meta.lastAudioPath),
    };
  }

  for (const row of sharesRes.data ?? []) {
    const cur = byQuestionId[row.question_id];
    if (!cur) continue;
    byQuestionId[row.question_id] = {
      ...cur,
      shareId: row.share_id,
      hasRecording: Boolean(row.audio_path) || cur.hasRecording,
    };
  }

  return NextResponse.json({ topicId, questions, byQuestionId });
}
