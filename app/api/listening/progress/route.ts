import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { computeListeningPartsBitmask, parseStoredAnswers } from "@/lib/listening-progress";
import {
  parseHighlights,
  serializeAnswers,
} from "@/lib/ielts-exam-progress-shared";
import { supabaseForUserData } from "@/lib/supabase-server";

const SELECT_COLS =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,updated_at";

function mapApiRow(r: {
  set_id: string;
  test_id: string;
  answers: Record<string, string> | null;
  current_part: number;
  parts_completed: number;
  submitted_at: string | null;
  correct_count: number | null;
  total_count: number | null;
  band: number | string | null;
  highlights: unknown;
  updated_at: string;
}) {
  return {
    setId: r.set_id,
    testId: r.test_id,
    answers: parseStoredAnswers(r.answers ?? {}),
    currentPart: Math.min(4, Math.max(1, r.current_part)) as 1 | 2 | 3 | 4,
    partsCompleted: r.parts_completed ?? 0,
    submittedAt: r.submitted_at,
    correctCount: r.correct_count,
    totalCount: r.total_count,
    band: r.band == null ? null : Number(r.band),
    highlights: parseHighlights(r.highlights),
    updatedAt: r.updated_at,
  };
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json([]);
  }
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId");
  const testId = url.searchParams.get("testId");
  const db = supabaseForUserData();
  try {
    let q = db
      .from("listening_progress")
      .select(SELECT_COLS)
      .eq("user_id", user.id);
    if (setId && testId) {
      q = q.eq("set_id", setId).eq("test_id", testId);
    }
    const { data, error } = await q.order("updated_at", { ascending: false });
    if (error) throw error;
    const list = (data ?? []).map(mapApiRow);
    if (setId && testId) {
      return NextResponse.json(list[0] ?? null);
    }
    return NextResponse.json(list);
  } catch (e) {
    console.error("listening progress GET", e);
    return NextResponse.json({ error: "Failed to load progress" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const setId = body?.setId;
    const testId = body?.testId;
    if (typeof setId !== "string" || typeof testId !== "string") {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }
    const answersRaw = body?.answers;
    const answersObj =
      answersRaw && typeof answersRaw === "object" && !Array.isArray(answersRaw)
        ? (answersRaw as Record<string, string>)
        : {};
    const answers = parseStoredAnswers(answersObj);
    const serialized = serializeAnswers(answers);
    let currentPart = Number(body?.currentPart);
    if (!Number.isFinite(currentPart) || currentPart < 1 || currentPart > 4) {
      currentPart = 1;
    }
    const partsCompleted = computeListeningPartsBitmask(answers, setId, testId);
    const submitted = Boolean(body?.submitted);
    const now = new Date().toISOString();

    const highlights = Array.isArray(body?.highlights) ? body.highlights : [];

    const row: Record<string, unknown> = {
      user_id: user.id,
      set_id: setId,
      test_id: testId,
      answers: serialized,
      current_part: currentPart,
      parts_completed: partsCompleted,
      highlights,
      is_public: true,
      updated_at: now,
    };

    if (submitted) {
      row.submitted_at = now;
      const correctCount = body?.correctCount;
      const totalCount = body?.totalCount;
      const band = body?.band;
      if (typeof correctCount === "number" && typeof totalCount === "number") {
        row.correct_count = correctCount;
        row.total_count = totalCount;
        row.band = band == null ? null : Number(band);
      }
    } else {
      row.submitted_at = null;
      row.correct_count = null;
      row.total_count = null;
      row.band = null;
    }

    const db = supabaseForUserData();
    const { error } = await db.from("listening_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("listening progress PUT", e);
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
