import { NextResponse } from "next/server";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { camQuestionsFromContent } from "@/lib/speaking-cam-questions";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Batch progress + share ids for all questions in a Cam test. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  const topicName = url.searchParams.get("topicName")?.trim() ?? "";

  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  const content = getSpeakingCamContent(setId, testId);
  if (!content) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const questions = camQuestionsFromContent(
    setId,
    testId,
    content,
    topicName || `${setId} ${testId}`,
  );
  const ids = questions.map((q) => q.id);
  if (ids.length === 0) {
    return NextResponse.json({ questions: [], byQuestionId: {} });
  }

  const db = supabaseForUserData();

  const [practiceRes, sharesRes] = await Promise.all([
    db.from("ielts_practice").select("question_id,draft,meta,history").in("question_id", ids),
    db
      .from("ielts_speaking_shares")
      .select("question_id,share_id,transcript,audio_path,feedback,updated_at")
      .in("question_id", ids)
      .eq("is_public", true),
  ]);

  const dbErr = practiceRes.error ?? sharesRes.error;
  if (dbErr) {
    const migration = camQuestionIdMigrationResponse(dbErr);
    if (migration) return migration;
    throw dbErr;
  }

  const byQuestionId: Record<
    string,
    {
      draft: string;
      shareId?: string;
      lastAudioPath?: string;
      overallBand?: number;
      hasRecording: boolean;
    }
  > = {};

  for (const id of ids) {
    byQuestionId[id] = { draft: "", hasRecording: false };
  }

  for (const row of practiceRes.data ?? []) {
    const meta =
      row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
        ? (row.meta as { shareId?: string; lastAudioPath?: string })
        : {};
    const history = Array.isArray(row.history) ? row.history : [];
    const last = history[0] as
      | { overall_band?: number; score?: number }
      | undefined;
    byQuestionId[row.question_id] = {
      draft: typeof row.draft === "string" ? row.draft : "",
      shareId: meta.shareId,
      lastAudioPath: meta.lastAudioPath,
      overallBand: last?.overall_band ?? last?.score,
      hasRecording: Boolean(meta.lastAudioPath),
    };
  }

  for (const row of sharesRes.data ?? []) {
    const cur = byQuestionId[row.question_id];
    if (!cur) continue;
    byQuestionId[row.question_id] = {
      ...cur,
      shareId: row.share_id,
      hasRecording: Boolean(row.audio_path),
      draft: row.transcript || cur.draft,
    };
  }

  return NextResponse.json({
    setId,
    testId,
    questions: questions.map((q) => ({
      id: q.id,
      part: q.part,
      text: q.text,
      number: Number.parseInt(q.id.split(":q").pop() ?? "0", 10),
    })),
    byQuestionId,
  });
}
