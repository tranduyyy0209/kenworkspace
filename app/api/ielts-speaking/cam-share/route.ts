import { NextResponse } from "next/server";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import { camQuestionId } from "@/lib/speaking-cam-questions";
import {
  loadCamMockSession,
  signSpeakingAudioPaths,
} from "@/lib/speaking-cam-mock-load";
import { getSupabaseServiceClient, supabaseForUserData } from "@/lib/supabase-server";

/** Public: full Cam test — all questions with audio + transcript (tutor, no login). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";

  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  const meta = getSpeakingCamTest(setId, testId);
  const content = getSpeakingCamContent(setId, testId);
  if (!meta || !content) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const topicName = `${meta.set.examLabel} – ${meta.label}`;

  const db = supabaseForUserData();
  const prefix = `cam:${setId}:${testId}:`;
  const { data: shares, error } = await db
    .from("ielts_speaking_shares")
    .select(
      "share_id,question_id,question_text,part,transcript,audio_path,feedback,fluency,duration_sec,updated_at",
    )
    .like("question_id", `${prefix}%`)
    .eq("is_public", true);

  if (error) throw error;

  const shareByQ = new Map((shares ?? []).map((s) => [s.question_id, s]));
  const storage = getSupabaseServiceClient();

  type Item = {
    questionId: string;
    part: string;
    number: number;
    questionText: string;
    shareId: string | null;
    transcript: string;
    audioUrl: string | null;
    feedback: unknown;
    updatedAt: string | null;
  };

  const itemRows: Omit<Item, "audioUrl">[] = [];

  function queueItems(
    part: "1" | "2" | "3",
    list: { number: number; text: string }[],
  ) {
    for (const q of list) {
      const qid = camQuestionId(setId, testId, part, q.number);
      const row = shareByQ.get(qid);
      itemRows.push({
        questionId: qid,
        part,
        number: q.number,
        questionText: q.text,
        shareId: row?.share_id ?? null,
        transcript: row?.transcript ?? "",
        feedback: row?.feedback ?? null,
        updatedAt: row?.updated_at ?? null,
      });
    }
  }

  queueItems("1", content.part1);
  queueItems("2", content.part2);
  queueItems("3", content.part3);

  const audioPaths = itemRows
    .map((row) => shareByQ.get(row.questionId)?.audio_path)
    .filter((p): p is string => Boolean(p));
  const signed = await signSpeakingAudioPaths(storage, audioPaths);

  const items: Item[] = itemRows.map((row) => {
    const path = shareByQ.get(row.questionId)?.audio_path;
    return {
      ...row,
      audioUrl: path ? (signed.get(path) ?? null) : null,
    };
  });

  const loadedMock = await loadCamMockSession(setId, testId, topicName, content);

  return NextResponse.json({
    setId,
    testId,
    title: topicName,
    examLabel: meta.set.examLabel,
    testLabel: meta.label,
    items,
    mockSession: loadedMock
      ? {
          conversation: loadedMock.conversation,
          overallBand: loadedMock.overallBand,
          completedAt: loadedMock.completedAt,
          fullTranscript: loadedMock.fullTranscript,
          audioUrl: loadedMock.audioUrl,
          backfilled: loadedMock.backfilled,
          audioParts: loadedMock.audioParts,
        }
      : null,
  });
}
