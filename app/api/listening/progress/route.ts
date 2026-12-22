import { getPartContent } from "@/lib/listening-part-content";
import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { forgetSpellingSeed } from "@/lib/ielts-mistakes/spelling.server";
import {
  computeListeningPartsBitmask,
  parseStoredAnswers,
} from "@/lib/listening-progress";
import {
  parseHighlights,
  serializeAnswers,
} from "@/lib/ielts-exam-progress-shared";
import { supabaseForUserData } from "@/lib/supabase-server";

const SELECT_COLS =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,completed_section_keys,correct_count,total_count,band,highlights,updated_at";
const SELECT_COLS_LEGACY =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,updated_at";

function isMissingColumn(
  error: { code?: string; message?: string } | null,
  column: string,
) {
  if (!error) return false;
  const msg = error.message ?? "";
  if (!new RegExp(column, "i").test(msg)) return false;
  return error.code === "PGRST204" || error.code === "42703";
}

function isMissingOptionalColumn(error: { code?: string; message?: string } | null) {
  return (
    isMissingColumn(error, "highlights") ||
    isMissingColumn(error, "completed_section_keys")
  );
}

type ListeningProgressDbRow = {
  set_id: string;
  test_id: string;
  answers: Record<string, string> | null;
  current_part: number;
  parts_completed: number;
  submitted_at: string | null;
  completed_section_keys?: string[] | null;
  correct_count: number | null;
  total_count: number | null;
  band: number | string | null;
  highlights?: unknown;
  updated_at: string;
};

function parseCompletedSectionKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((k): k is string => typeof k === "string" && k.length > 0);
}

function mapApiRow(r: ListeningProgressDbRow) {
  return {
    setId: r.set_id,
    testId: r.test_id,
    answers: parseStoredAnswers(r.answers ?? {}),
    currentPart: Math.min(4, Math.max(1, r.current_part)) as 1 | 2 | 3 | 4,
    partsCompleted: r.parts_completed ?? 0,
    submittedAt: r.submitted_at,
    completedSectionKeys: parseCompletedSectionKeys(r.completed_section_keys),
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
    const buildQuery = (cols: string) => {
      let q = db.from("listening_progress").select(cols).eq("user_id", user.id);
      if (setId && testId) {
        q = q.eq("set_id", setId).eq("test_id", testId);
      }
      return q.order("updated_at", { ascending: false });
    };
    let { data, error } = await buildQuery(SELECT_COLS);
    if (isMissingOptionalColumn(error)) {
      ({ data, error } = await buildQuery(SELECT_COLS_LEGACY));
    }
    if (error) throw error;
    const rows = (data ?? []) as unknown as ListeningProgressDbRow[];
    const list = rows.map((r) =>
      mapApiRow({ ...r, highlights: r.highlights ?? [] }),
    );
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
  // New answers can give new near-miss spelling words.
  forgetSpellingSeed(user.id);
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
    const sectionKey =
      typeof body?.sectionKey === "string" && body.sectionKey.trim()
        ? body.sectionKey.trim()
        : null;
    const partsCompleted = computeListeningPartsBitmask(answers, getPartContent(setId, testId));
    const submitted = Boolean(body?.submitted);
    const now = new Date().toISOString();

    const highlights = Array.isArray(body?.highlights) ? body.highlights : [];

    const db = supabaseForUserData();
    const existingQuery = db
      .from("listening_progress")
      .select("completed_section_keys")
      .eq("user_id", user.id)
      .eq("set_id", setId)
      .eq("test_id", testId);
    const existingRes = await existingQuery.maybeSingle();
    let existingRow = existingRes.data;
    const existingErr = existingRes.error;
    if (isMissingOptionalColumn(existingErr)) {
      existingRow = null;
    }

    const existing = existingRow as ListeningProgressDbRow | null;
    const completedKeys = new Set(
      parseCompletedSectionKeys(existing?.completed_section_keys),
    );
    if (submitted && sectionKey) {
      completedKeys.add(sectionKey);
    }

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
    if (completedKeys.size > 0) {
      row.completed_section_keys = [...completedKeys];
    }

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

    const { error } = await db.from("listening_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (isMissingOptionalColumn(error)) {
      delete row.completed_section_keys;
      delete row.highlights;
      const { error: retryErr } = await db.from("listening_progress").upsert(row, {
        onConflict: "user_id,set_id,test_id",
      });
      if (retryErr) throw retryErr;
    } else if (error) {
      throw error;
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("listening progress PUT", e);
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
