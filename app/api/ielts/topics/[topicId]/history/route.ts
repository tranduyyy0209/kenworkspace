import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { createClient } from "@supabase/supabase-js";
import { loadTopicPracticeHistory } from "@/lib/speaking-topic-practice-history";
import {
  parseTopicMockSessionMeta,
  topicMockSessionId,
} from "@/lib/speaking-topic-mock-session";
import { signSpeakingAudioPaths } from "@/lib/speaking-cam-mock-load";
import {
  deleteTopicPracticeAttempt,
  deleteTopicPracticeQuestion,
} from "@/lib/speaking-topic-delete-history";
import { getSupabaseServiceClient, supabaseForUserData } from "@/lib/supabase-server";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

/** Practice history for all questions in a custom speaking topic. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  const { topicId } = await params;
  try {
    const supabase = getSupabase();

    const { data: topic, error: topicErr } = await supabase
      .from("ielts_topics")
      .select("id,name")
      .eq("id", topicId)
      .maybeSingle();
    if (topicErr) throw topicErr;
    if (!topic) {
      return NextResponse.json({ error: "Topic not found" }, { status: 404 });
    }

    const { data: questions, error: qErr } = await supabase
      .from("ielts_questions")
      .select("id,text,part,created_at")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: true });
    if (qErr) throw qErr;

    const ids = (questions ?? []).map((q) => q.id);
    const practiceById = new Map<
      string,
      { draft?: string | null; meta?: unknown; history?: unknown }
    >();
    const sharesByQ = new Map<
      string,
      { audio_path?: string | null; transcript?: string | null }
    >();

    if (ids.length > 0) {
      const [practiceRes, sharesRes] = await Promise.all([
        supabase
          .from("ielts_practice")
          .select("question_id,draft,history,meta")
          .in("question_id", ids),
        supabase
          .from("ielts_speaking_shares")
          .select("question_id,audio_path,transcript")
          .in("question_id", ids),
      ]);
      if (practiceRes.error) throw practiceRes.error;
      if (sharesRes.error) throw sharesRes.error;

      for (const row of practiceRes.data ?? []) {
        practiceById.set(row.question_id, row);
      }
      for (const row of sharesRes.data ?? []) {
        sharesByQ.set(row.question_id, row);
      }
    }

    const practiceQuestions = await loadTopicPracticeHistory({
      questions: questions ?? [],
      practiceById,
      sharesByQ,
    });

    const mockSessionId = topicMockSessionId(topicId);
    const { data: mockRow } = await supabase
      .from("ielts_practice")
      .select("draft,meta")
      .eq("question_id", mockSessionId)
      .maybeSingle();
    const mockMeta = parseTopicMockSessionMeta(mockRow?.meta);
    let mockSession = null;
    if (mockMeta) {
      const storage = getSupabaseServiceClient();
      const audioPath = mockMeta.audioPath;
      const signed = audioPath
        ? await signSpeakingAudioPaths(storage, [audioPath])
        : new Map<string, string>();
      mockSession = {
        title: topic.name ?? "Speaking topic",
        conversation: mockMeta.conversation,
        overallBand: mockMeta.overallBand,
        completedAt: mockMeta.completedAt,
        audioUrl: audioPath ? signed.get(audioPath) ?? null : null,
      };
    }

    return NextResponse.json({ practiceQuestions, mockSession });
  } catch (e) {
    console.error("ielts topic history GET", e);
    return NextResponse.json(
      { error: "Failed to load topic history" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ topicId: string }> },
) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
  const { topicId } = await params;
  const url = new URL(req.url);
  const scope = url.searchParams.get("scope")?.trim() ?? "";
  const questionId = url.searchParams.get("questionId")?.trim() ?? "";
  const practicedAt = url.searchParams.get("practicedAt")?.trim() ?? "";

  const db = supabaseForUserData();
  const storage = getSupabaseServiceClient();

  try {
    if (scope === "question") {
      if (!questionId) {
        return NextResponse.json({ error: "questionId required" }, { status: 400 });
      }
      const result = await deleteTopicPracticeQuestion(db, storage, {
        topicId,
        questionId,
      });
      return NextResponse.json({ ok: true, scope, ...result });
    }

    if (scope === "attempt") {
      if (!questionId || !practicedAt) {
        return NextResponse.json(
          { error: "questionId and practicedAt required" },
          { status: 400 },
        );
      }
      const result = await deleteTopicPracticeAttempt(db, storage, {
        topicId,
        questionId,
        practicedAt,
      });
      return NextResponse.json({ ok: true, scope, ...result });
    }

    return NextResponse.json(
      { error: "scope required: question or attempt" },
      { status: 400 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "delete_failed";
    if (message === "invalid_question" || message === "attempt_not_found") {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error("ielts topic history DELETE", err);
    return NextResponse.json({ error: "delete_failed" }, { status: 500 });
  }
}
