import { NextResponse } from "next/server";
import type { Highlight } from "@/components/ielts";
import { parseHighlights } from "@/lib/ielts-exam-progress-shared";
import { supabaseForUserData } from "@/lib/supabase-server";

const EXAM_TYPES = new Set([
  "reading",
  "listening",
  "writing",
  "speaking_cam",
  "speaking_topic",
  "writing_custom",
]);

type ExamType =
  | "reading"
  | "listening"
  | "writing"
  | "speaking_cam"
  | "speaking_topic"
  | "writing_custom";

const LEGACY_TABLE: Record<ExamType, string> = {
  reading: "reading_progress",
  listening: "listening_progress",
  writing: "writing_progress",
  speaking_cam: "reading_progress",
  speaking_topic: "reading_progress",
  writing_custom: "writing_progress",
};

function mergeHighlights(rows: Highlight[][]): Highlight[] {
  const byId = new Map<string, Highlight>();
  for (const list of rows) {
    for (const h of list) {
      if (!h?.id) continue;
      byId.set(h.id, h);
    }
  }
  return [...byId.values()];
}

async function migrateLegacyHighlights(
  db: ReturnType<typeof supabaseForUserData>,
  examType: ExamType,
  setId: string,
  testId: string,
): Promise<Highlight[]> {
  if (examType === "speaking_cam" || examType === "speaking_topic" || examType === "writing_custom") {
    return [];
  }

  const table = LEGACY_TABLE[examType];
  const { data, error } = await db
    .from(table)
    .select("highlights")
    .eq("set_id", setId)
    .eq("test_id", testId);
  if (error) throw error;

  const merged = mergeHighlights(
    (data ?? []).map((r) => parseHighlights(r.highlights)),
  );
  if (merged.length === 0) return [];

  const now = new Date().toISOString();
  await db.from("ielts_shared_reviews").upsert(
    {
      exam_type: examType,
      set_id: setId,
      test_id: testId,
      highlights: merged,
      updated_at: now,
    },
    { onConflict: "exam_type,set_id,test_id" },
  );

  return merged;
}

/** Public shared review notes for one IELTS test — no login. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const examType = url.searchParams.get("examType")?.trim() ?? "";
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";

  if (!EXAM_TYPES.has(examType) || !setId || !testId) {
    return NextResponse.json({ error: "Invalid params" }, { status: 400 });
  }

  const db = supabaseForUserData();
  try {
    const { data: row, error } = await db
      .from("ielts_shared_reviews")
      .select("highlights, updated_at")
      .eq("exam_type", examType)
      .eq("set_id", setId)
      .eq("test_id", testId)
      .maybeSingle();
    if (error) throw error;

    let highlights = parseHighlights(row?.highlights);
    // Only when nothing was ever saved here (an emptied list stays empty).
    if (!row) {
      highlights = await migrateLegacyHighlights(
        db,
        examType as ExamType,
        setId,
        testId,
      );
    }

    return NextResponse.json({
      highlights,
      updatedAt: row?.updated_at ?? null,
    });
  } catch (e) {
    console.error("ielts-shared-reviews GET", e);
    return NextResponse.json(
      { error: "Failed to load shared reviews" },
      { status: 500 },
    );
  }
}

/** Save public review notes — visible to all users and guests. */
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const examType =
      typeof body?.examType === "string" ? body.examType.trim() : "";
    const setId = typeof body?.setId === "string" ? body.setId.trim() : "";
    const testId = typeof body?.testId === "string" ? body.testId.trim() : "";
    if (!EXAM_TYPES.has(examType) || !setId || !testId) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const highlights = parseHighlights(body?.highlights);
    const now = new Date().toISOString();
    const db = supabaseForUserData();

    const { error } = await db.from("ielts_shared_reviews").upsert(
      {
        exam_type: examType,
        set_id: setId,
        test_id: testId,
        highlights,
        updated_at: now,
      },
      { onConflict: "exam_type,set_id,test_id" },
    );
    if (error) throw error;

    return NextResponse.json({ ok: true, updatedAt: now });
  } catch (e) {
    console.error("ielts-shared-reviews PUT", e);
    return NextResponse.json(
      { error: "Failed to save shared reviews" },
      { status: 500 },
    );
  }
}
