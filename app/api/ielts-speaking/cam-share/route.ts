import { NextResponse } from "next/server";
import { signedSpeakingAudioUrl } from "@/lib/ielts-speaking-audio-storage";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import {
  camQuestionId,
  camQuestionsFromContent,
} from "@/lib/speaking-cam-questions";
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
  const questions = camQuestionsFromContent(setId, testId, content, topicName);
  const ids = questions.map((q) => q.id);

  const db = supabaseForUserData();
  const { data: shares, error } = await db
    .from("ielts_speaking_shares")
    .select(
      "share_id,question_id,question_text,part,transcript,audio_path,feedback,fluency,duration_sec,updated_at",
    )
    .in("question_id", ids)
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

  const items: Item[] = [];

  async function addItems(
    part: "1" | "2" | "3",
    list: { number: number; text: string }[],
  ) {
    for (const q of list) {
      const qid = camQuestionId(setId, testId, part, q.number);
      const row = shareByQ.get(qid);
      let audioUrl: string | null = null;
      if (storage && row?.audio_path) {
        audioUrl = await signedSpeakingAudioUrl(storage, row.audio_path);
      }
      items.push({
        questionId: qid,
        part,
        number: q.number,
        questionText: q.text,
        shareId: row?.share_id ?? null,
        transcript: row?.transcript ?? "",
        audioUrl,
        feedback: row?.feedback ?? null,
        updatedAt: row?.updated_at ?? null,
      });
    }
  }

  await addItems("1", content.part1);
  await addItems("2", content.part2);
  await addItems("3", content.part3);

  return NextResponse.json({
    setId,
    testId,
    title: topicName,
    examLabel: meta.set.examLabel,
    testLabel: meta.label,
    items,
  });
}
