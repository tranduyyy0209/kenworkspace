import { NextResponse } from "next/server";
import { signedSpeakingAudioUrl } from "@/lib/ielts-speaking-audio-storage";
import { supabaseForUserData } from "@/lib/supabase-server";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

/** Public share: audio + transcript + structured feedback (no login). */
export async function GET(req: Request) {
  const shareId = new URL(req.url).searchParams.get("shareId")?.trim() ?? "";
  if (!shareId) {
    return NextResponse.json({ error: "shareId required" }, { status: 400 });
  }

  const db = supabaseForUserData();
  const { data, error } = await db
    .from("ielts_speaking_shares")
    .select(
      "share_id,question_id,question_text,part,topic_name,transcript,audio_path,feedback,fluency,duration_sec,created_at",
    )
    .eq("share_id", shareId)
    .eq("is_public", true)
    .maybeSingle();

  if (error) throw error;
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!data.audio_path || !data.transcript?.trim()) {
    return NextResponse.json(
      { error: "Recording not ready yet" },
      { status: 404 },
    );
  }

  let audioUrl: string | null = null;
  const storage = getSupabaseServiceClient();
  if (storage && data.audio_path) {
    audioUrl = await signedSpeakingAudioUrl(storage, data.audio_path);
  }

  return NextResponse.json({
    shareId: data.share_id,
    questionId: data.question_id,
    questionText: data.question_text,
    part: data.part,
    topicName: data.topic_name,
    transcript: data.transcript,
    feedback: data.feedback,
    fluency: data.fluency,
    durationSec: data.duration_sec,
    createdAt: data.created_at,
    audioUrl,
  });
}
