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
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,explanations_by_question,correct_answers,time_taken_seconds,updated_at";
const SELECT_COLS_LEGACY =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,updated_at";
const SELECT_COLS_NO_HIGHLIGHTS =
  "set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,updated_at";

function isMissingColumn(
  error: { code?: string; message?: string } | null,
  column: string,
) {
  return (
    error?.code === "PGRST204" &&
    new RegExp(column, "i").test(error.message ?? "")
  );
}

type ReadingProgressDbRow = {
  set_id: string;
  test_id: string;
  answers: Record<string, string> | null;
  current_part: number;
  parts_completed: number;
  submitted_at: string | null;
  correct_count: number | null;
  total_count: number | null;
  band: number | string | null;
  highlights?: unknown;
  explanations_by_question?: unknown;
  correct_answers?: unknown;
  time_taken_seconds?: number | null;
  updated_at: string;
};

function mapApiRow(r: ReadingProgressDbRow) {
  return {
    setId: r.set_id,
    testId: r.test_id,
    answers: parseStoredAnswers(r.answers ?? {}),
    currentPart: Math.min(3, Math.max(1, r.current_part)) as 1 | 2 | 3,
    partsCompleted: r.parts_completed ?? 0,
    submittedAt: r.submitted_at,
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
    if (isMissingColumn(error, "explanations_by_question|correct_answers|time_taken_seconds")) {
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
    const partsCompleted = computePartsCompletedBitmask(answers);
    const submitted = Boolean(body?.submitted);
    const now = new Date().toISOString();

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
      if (Object.keys(answers).length === 0) {
        row.explanations_by_question = {};
        row.correct_answers = null;
        row.time_taken_seconds = null;
      }
    }

    const db = supabaseForUserData();
    let { error } = await db.from("reading_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (
      isMissingColumn(error, "explanations_by_question|correct_answers|time_taken_seconds")
    ) {
      const {
        explanations_by_question: _e,
        correct_answers: _c,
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
