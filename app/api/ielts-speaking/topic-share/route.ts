import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { questionsToPartContent } from "@/lib/custom-speaking-topic";

function getSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key);
}

async function signedAudioUrl(
  supabase: ReturnType<typeof getSupabase>,
  audioPath: string,
): Promise<string | null> {
  if (!audioPath?.trim()) return null;
  const { data, error } = await supabase.storage
    .from("ielts-speaking-audio")
    .createSignedUrl(audioPath, 3600);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

/** Public share page data for a custom speaking topic (all questions + recordings). */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const topicId = url.searchParams.get("topicId")?.trim() ?? "";
  if (!topicId) {
    return NextResponse.json({ error: "topicId required" }, { status: 400 });
  }

  try {
    const supabase = getSupabase();
    const { data: topic, error: topicErr } = await supabase
      .from("ielts_topics")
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

    const { data: questions, error: qErr } = await supabase
      .from("ielts_questions")
      .select("id,text,part,created_at")
      .eq("topic_id", topicId)
      .order("created_at", { ascending: true });
    if (qErr) throw qErr;

    const ids = (questions ?? []).map((q) => q.id);
    const content = questionsToPartContent(
      (questions ?? []).map((q) => ({
        id: q.id,
        topicId,
        text: q.text,
        part: q.part as "1" | "2" | "3",
        createdAt: q.created_at,
      })),
    );

    const numberFor = (part: "1" | "2" | "3", id: string): number => {
      const list =
        part === "1" ? content.part1 : part === "2" ? content.part2 : content.part3;
      const qs = (questions ?? [])
        .filter((x) => x.part === part)
        .sort(
          (a, b) =>
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        );
      const idx = qs.findIndex((x) => x.id === id);
      return idx >= 0 ? idx + 1 : 0;
    };

    let shares: {
      question_id: string;
      share_id: string;
      transcript: string;
      audio_path: string;
      feedback: unknown;
      part: string;
      updated_at: string;
    }[] = [];

    if (ids.length > 0) {
      const { data, error } = await supabase
        .from("ielts_speaking_shares")
        .select(
          "question_id,share_id,transcript,audio_path,feedback,part,updated_at",
        )
        .in("question_id", ids)
        .eq("is_public", true);
      if (error) throw error;
      shares = data ?? [];
    }

    const items = await Promise.all(
      shares.map(async (s) => ({
        questionId: s.question_id,
        part: s.part,
        number: numberFor(s.part as "1" | "2" | "3", s.question_id),
        questionText:
          (questions ?? []).find((q) => q.id === s.question_id)?.text ?? "",
        shareId: s.share_id,
        transcript: s.transcript,
        audioUrl: await signedAudioUrl(supabase, s.audio_path),
        feedback: s.feedback,
        updatedAt: s.updated_at,
      })),
    );

    items.sort((a, b) => {
      const pa = Number(a.part) - Number(b.part);
      if (pa !== 0) return pa;
      return a.number - b.number;
    });

    return NextResponse.json({
      title: topic.name,
      topicId,
      items,
    });
  } catch (e) {
    console.error("topic-share GET", e);
    return NextResponse.json({ error: "Failed to load share" }, { status: 500 });
  }
}
