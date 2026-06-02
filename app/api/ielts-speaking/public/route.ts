import { NextResponse } from "next/server";
import { supabaseForUserData } from "@/lib/supabase-server";

/** List recent public IELTS speaking shares — no login. */
export async function GET() {
  const db = supabaseForUserData();
  try {
    const { data: rows, error } = await db
      .from("ielts_speaking_shares")
      .select(
        "share_id,question_id,question_text,part,topic_name,transcript,audio_path,updated_at",
      )
      .eq("is_public", true)
      .order("updated_at", { ascending: false })
      .limit(80);
    if (error) throw error;

    const list = (rows ?? [])
      .filter(
        (r) =>
          r.share_id &&
          r.audio_path &&
          typeof r.transcript === "string" &&
          r.transcript.trim().length > 0,
      )
      .map((r) => ({
        shareId: String(r.share_id),
        questionId: String(r.question_id ?? ""),
        questionText: String(r.question_text ?? ""),
        part: String(r.part ?? ""),
        topicName: typeof r.topic_name === "string" ? r.topic_name : "",
        updatedAt: String(r.updated_at ?? ""),
      }));

    return NextResponse.json(list);
  } catch (e) {
    console.error("ielts-speaking public GET", e);
    return NextResponse.json(
      { error: "Failed to load public speaking" },
      { status: 500 },
    );
  }
}
