import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  computePartsCompletedBitmask,
  parseStoredAnswers,
} from "@/lib/reading-progress";
import {
  parseHighlights,
  serializeAnswers,
} from "@/lib/ielts-exam-progress-shared";
import {
  parseCorrectAnswersFromDb,
  parseStoredExplanationsFromDb,
  serializeCorrectAnswersForDb,
  serializeStoredExplanationsForDb,
  type StoredReadingExplanationEntry,
} from "@/lib/reading-progress-review";
import type { ReadingAnswer } from "@/lib/reading-data";
import { supabaseForUserData } from "@/lib/supabase-server";

const SELECT_COLS =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,ever_submitted_at,completed_section_keys,correct_count,total_count,band,highlights,explanations_by_question,correct_answers,time_taken_seconds,updated_at";
const SELECT_COLS_LEGACY =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,updated_at";
const SELECT_COLS_NO_HIGHLIGHTS =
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

function isMissingOptionalColumn(
  error: { code?: string; message?: string } | null,
) {
  return (
    isMissingColumn(error, "highlights") ||
    isMissingColumn(error, "ever_submitted_at") ||
    isMissingColumn(error, "completed_section_keys") ||
    isMissingColumn(error, "explanations_by_question") ||
    isMissingColumn(error, "correct_answers") ||
    isMissingColumn(error, "time_taken_seconds")
  );
}

type ReadingProgressDbRow = {
  set_id: string;
  test_id: string;
  answers: Record<string, string> | null;
  current_part: number;
  parts_completed: number;
  submitted_at: string | null;
  ever_submitted_at?: string | null;
  completed_section_keys?: string[] | null;
  correct_count: number | null;
  total_count: number | null;
  band: number | string | null;
  highlights?: unknown;
  explanations_by_question?: unknown;
  correct_answers?: unknown;
  time_taken_seconds?: number | null;
  updated_at: string;
};

function parseCompletedSectionKeys(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((k): k is string => typeof k === "string" && k.length > 0);
}

function mapApiRow(r: ReadingProgressDbRow) {
  return {
    setId: r.set_id,
    testId: r.test_id,
    answers: parseStoredAnswers(r.answers ?? {}),
    currentPart: Math.min(3, Math.max(1, r.current_part)) as 1 | 2 | 3,
    partsCompleted: r.parts_completed ?? 0,
    submittedAt: r.submitted_at,
    everSubmittedAt: r.ever_submitted_at ?? r.submitted_at,
    completedSectionKeys: parseCompletedSectionKeys(r.completed_section_keys),
    correctCount: r.correct_count,
    totalCount: r.total_count,
    band: r.band == null ? null : Number(r.band),
    highlights: parseHighlights(r.highlights),
    explanationsByQuestion: parseStoredExplanationsFromDb(
      r.explanations_by_question,
    ),
    correctAnswers: parseCorrectAnswersFromDb(r.correct_answers) ?? undefined,
    timeTakenSeconds:
      typeof r.time_taken_seconds === "number" ? r.time_taken_seconds : null,
    updatedAt: r.updated_at,
  };
}

function parseStoredExplanationsInput(
  raw: unknown,
): Record<number, StoredReadingExplanationEntry> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const parsed = parseStoredExplanationsFromDb(raw);
  return Object.keys(parsed).length > 0 ? parsed : null;
}

function parseCorrectAnswersInput(raw: unknown): Record<number, ReadingAnswer> | null {
  return parseCorrectAnswersFromDb(raw);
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
      let q = db.from("reading_progress").select(cols).eq("user_id", user.id);
      if (setId && testId) {
        q = q.eq("set_id", setId).eq("test_id", testId);
      }
      return q.order("updated_at", { ascending: false });
    };
    let { data, error } = await buildQuery(SELECT_COLS);
    if (isMissingOptionalColumn(error)) {
      ({ data, error } = await buildQuery(SELECT_COLS_LEGACY));
    }
    if (isMissingColumn(error, "highlights")) {
      ({ data, error } = await buildQuery(SELECT_COLS_NO_HIGHLIGHTS));
    }
    if (error) throw error;
    const rows = (data ?? []) as unknown as ReadingProgressDbRow[];
    const list = rows.map((r) =>
      mapApiRow({ ...r, highlights: r.highlights ?? [] }),
    );
    if (setId && testId) {
      return NextResponse.json(list[0] ?? null);
    }
    return NextResponse.json(list);
  } catch (e) {
    console.error("reading progress GET", e);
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
    if (!Number.isFinite(currentPart) || currentPart < 1 || currentPart > 3) {
      currentPart = 1;
    }
    const retake = Boolean(body?.retake);
    const sectionKey =
      typeof body?.sectionKey === "string" && body.sectionKey.trim()
        ? body.sectionKey.trim()
        : null;
    const partsCompleted = computePartsCompletedBitmask(answers);
    const submitted = Boolean(body?.submitted);
    const now = new Date().toISOString();

    const db = supabaseForUserData();
    const existingQuery = db
      .from("reading_progress")
      .select(
        "submitted_at, ever_submitted_at, completed_section_keys, correct_count, total_count, band",
      )
      .eq("user_id", user.id)
      .eq("set_id", setId)
      .eq("test_id", testId);
    const existingRes = await existingQuery.maybeSingle();
    let existingRow = existingRes.data;
    const existingErr = existingRes.error;
    if (isMissingOptionalColumn(existingErr)) {
      ({ data: existingRow } = await db
        .from("reading_progress")
        .select("submitted_at, correct_count, total_count, band")
        .eq("user_id", user.id)
        .eq("set_id", setId)
        .eq("test_id", testId)
        .maybeSingle());
    }

    const existing = existingRow as ReadingProgressDbRow | null;
    const completedKeys = new Set(parseCompletedSectionKeys(existing?.completed_section_keys));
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
      updated_at: now,
    };
    if (Array.isArray(body?.highlights)) {
      row.highlights = body.highlights;
      row.is_public = true;
    }
    if (completedKeys.size > 0) {
      row.completed_section_keys = [...completedKeys];
    }

    const storedExplanations = parseStoredExplanationsInput(
      body?.explanationsByQuestion,
    );
    if (storedExplanations) {
      row.explanations_by_question =
        serializeStoredExplanationsForDb(storedExplanations);
    }

    const storedCorrectAnswers = parseCorrectAnswersInput(body?.correctAnswers);
    if (storedCorrectAnswers) {
      row.correct_answers = serializeCorrectAnswersForDb(storedCorrectAnswers);
    }

    if (typeof body?.timeTakenSeconds === "number" && body.timeTakenSeconds >= 0) {
      row.time_taken_seconds = Math.floor(body.timeTakenSeconds);
    }

    if (submitted) {
      row.submitted_at = now;
      row.ever_submitted_at = existing?.ever_submitted_at ?? existing?.submitted_at ?? now;
      const correctCount = body?.correctCount;
      const totalCount = body?.totalCount;
      const band = body?.band;
      if (typeof correctCount === "number" && typeof totalCount === "number") {
        row.correct_count = correctCount;
        row.total_count = totalCount;
        row.band = band == null ? null : Number(band);
      }
    } else if (retake) {
      row.submitted_at = null;
      row.ever_submitted_at =
        existing?.ever_submitted_at ?? existing?.submitted_at ?? null;
      row.correct_count = existing?.correct_count ?? null;
      row.total_count = existing?.total_count ?? null;
      row.band = existing?.band == null ? null : Number(existing.band);
    } else if (body?.submitted === false) {
      row.submitted_at = null;
      row.correct_count = null;
      row.total_count = null;
      row.band = null;
      row.ever_submitted_at =
        existing?.ever_submitted_at ?? existing?.submitted_at ?? null;
      if (Object.keys(answers).length === 0) {
        row.explanations_by_question = {};
        row.correct_answers = null;
        row.time_taken_seconds = null;
      }
    } else if (existing?.submitted_at) {
      row.submitted_at = existing.submitted_at;
      row.correct_count = existing.correct_count;
      row.total_count = existing.total_count;
      row.band = existing.band == null ? null : Number(existing.band);
      row.ever_submitted_at =
        existing.ever_submitted_at ?? existing.submitted_at;
    }

    let { error } = await db.from("reading_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (isMissingOptionalColumn(error)) {
      const {
        highlights: _h,
        is_public: _p,
        ever_submitted_at: _e,
        completed_section_keys: _c,
        explanations_by_question: _eq,
        correct_answers: _ca,
        time_taken_seconds: _t,
        ...legacyRow
      } = row;
      ({ error } = await db.from("reading_progress").upsert(legacyRow, {
        onConflict: "user_id,set_id,test_id",
      }));
    }
    if (isMissingColumn(error, "highlights") && "highlights" in row) {
      const { highlights: _h, is_public: _p, ...legacyRow } = row;
      ({ error } = await db.from("reading_progress").upsert(legacyRow, {
        onConflict: "user_id,set_id,test_id",
      }));
    }
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("reading progress PUT", e);
    return NextResponse.json({ error: "Failed to save progress" }, { status: 500 });
  }
}
