import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

/** Batch practice + share progress for all questions in a custom speaking topic. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  const { topicId } = await params;
  try {
    const supabase = getSupabase();

    const { data: topic, error: topicErr } = await supabase
      .from("ielts_topics")
      .select("id,name,is_public")
      .eq("id", topicId)
      .maybeSingle();
    if (topicErr) throw topicErr;
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const { data: questions, error: qErr } = await supabase
      .from("ielts_questions")
      .select("id,topic_id,text,part,created_at")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: true });
    if (qErr) throw qErr;

    const ids = (questions ?? []).map((q) => q.id);
    const byQuestionId: Record<
      string,
      {
        draft: string;
        shareId?: string;
        lastAudioPath?: string;
        overallBand?: number;
        hasRecording: boolean;
        hasPracticeRecording: boolean;
      }
    > = {};

    for (const id of ids) {
      byQuestionId[id] = {
        draft: "",
        hasRecording: false,
        hasPracticeRecording: false,
      };
    }

    if (ids.length > 0) {
      const [practiceRes, sharesRes] = await Promise.all([
        supabase
          .from("ielts_practice")
          .select("question_id,draft,history,meta")
          .in("question_id", ids),
        supabase
          .from("ielts_speaking_shares")
          .select(
            "question_id,share_id,transcript,audio_path,feedback,updated_at",
          )
          .in("question_id", ids),
      ]);
      if (practiceRes.error) throw practiceRes.error;
      if (sharesRes.error) throw sharesRes.error;

      const sharesByQ = new Map(
        (sharesRes.data ?? []).map((r) => [r.question_id, r]),
      );

      for (const row of practiceRes.data ?? []) {
        const meta =
          row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
            ? (row.meta as { shareId?: string; lastAudioPath?: string })
            : {};
        const history = Array.isArray(row.history) ? row.history : [];
        const last = history[0] as
          | { overall_band?: number; score?: number }
          | undefined;
        const share = sharesByQ.get(row.question_id);
        const hasRecording = Boolean(
          meta.lastAudioPath || share?.audio_path,
        );
        byQuestionId[row.question_id] = {
          draft:
            (typeof share?.transcript === "string" && share.transcript.trim()) ||
            (typeof row.draft === "string" ? row.draft : ""),
          shareId: share?.share_id ?? meta.shareId,
          lastAudioPath: meta.lastAudioPath ?? share?.audio_path ?? undefined,
          overallBand: last?.overall_band ?? last?.score,
          hasRecording,
          hasPracticeRecording: hasRecording,
        };
      }

      for (const share of sharesRes.data ?? []) {
        const cur = byQuestionId[share.question_id];
        if (!cur) continue;
        const fb = share.feedback as { overall_band?: number } | null;
        byQuestionId[share.question_id] = {
          ...cur,
          shareId: share.share_id,
          draft: share.transcript || cur.draft,
          hasRecording: Boolean(share.audio_path),
          hasPracticeRecording: Boolean(share.audio_path),
          overallBand:
            cur.overallBand ??
            (typeof fb?.overall_band === "number" ? fb.overall_band : undefined),
        };
      }
    }

    return NextResponse.json({
      topicId,
      topicName: topic.name,
      isPublic: topic.is_public !== false,
      questions: (questions ?? []).map((q) => ({
        id: q.id,
        topicId: q.topic_id,
        text: q.text,
        part: q.part,
        createdAt: q.created_at,
      })),
      byQuestionId,
    });
  } catch (e) {
    console.error("ielts topic progress GET", e);
    return NextResponse.json(
      { error: "Failed to load topic progress" },
      { status: 500 },
    );
  }
}
