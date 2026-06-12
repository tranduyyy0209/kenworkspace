import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolvePublicAuthor } from "@/lib/ensure-ielts-public-user";
import {
  computePartsCompletedBitmask,
  parseStoredAnswers,
} from "@/lib/reading-progress";
import { parseHighlights, serializeAnswers } from "@/lib/ielts-exam-progress-shared";
import {
  parseCorrectAnswersFromDb,
  parseStoredExplanationsFromDb,
  serializeCorrectAnswersForDb,
  serializeStoredExplanationsForDb,
} from "@/lib/reading-progress-review";
import { supabaseForUserData } from "@/lib/supabase-server";

const SELECT_COLS =
  "user_id,set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,explanations_by_question,correct_answers,time_taken_seconds,updated_at";
const SELECT_COLS_LEGACY =
  "user_id,set_id,test_id,answers,current_part,parts_completed,submitted_at,correct_count,total_count,band,highlights,updated_at";

function mapDetailRow(
  r: {
    set_id: string;
    test_id: string;
    answers: Record<string, string> | null;
    current_part: number;
    submitted_at: string | null;
    highlights: unknown;
    explanations_by_question?: unknown;
    correct_answers?: unknown;
    time_taken_seconds?: number | null;
  },
  username: string,
  isOwner: boolean,
) {
  const part = Number(r.current_part);
  return {
    username,
    setId: r.set_id,
    testId: r.test_id,
    answers: parseStoredAnswers(r.answers ?? {}),
    currentPart: (part >= 1 && part <= 3 ? part : 1) as 1 | 2 | 3,
    submittedAt: r.submitted_at,
    highlights: parseHighlights(r.highlights),
    explanationsByQuestion: parseStoredExplanationsFromDb(
      r.explanations_by_question,
    ),
    correctAnswers: parseCorrectAnswersFromDb(r.correct_answers) ?? undefined,
    timeTakenSeconds:
      typeof r.time_taken_seconds === "number" ? r.time_taken_seconds : null,
    isOwner,
  };
}

function hasReviewContent(row: {
  submitted_at: string | null;
  highlights: unknown;
  answers: Record<string, string> | null;
}): boolean {
  if (row.submitted_at) return true;
  if (parseHighlights(row.highlights).length > 0) return true;
  return Object.keys(parseStoredAnswers(row.answers ?? {})).length > 0;
}

/** List or fetch shared IELTS reading — no login. */
export async function GET(req: Request) {
  const viewer = await getAuthUser(req);
  const url = new URL(req.url);
  const username = url.searchParams.get("username")?.trim() ?? "";
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  const db = supabaseForUserData();

  try {
    if (username && setId && testId) {
      const author = await resolvePublicAuthor(db, username);
      if (!author) {
        return NextResponse.json({ error: "User not found" }, { status: 404 });
      }

      let { data: row, error } = await db
        .from("reading_progress")
        .select(SELECT_COLS)
        .eq("user_id", author.id)
        .eq("set_id", setId)
        .eq("test_id", testId)
        .maybeSingle();
      if (
        error?.code === "PGRST204" &&
        /explanations_by_question|correct_answers|time_taken_seconds/i.test(
          error.message ?? "",
        )
      ) {
        ({ data: row, error } = await db
          .from("reading_progress")
          .select(SELECT_COLS_LEGACY)
          .eq("user_id", author.id)
          .eq("set_id", setId)
          .eq("test_id", testId)
          .maybeSingle());
      }
      if (error) throw error;
      if (!row || !hasReviewContent(row)) {
        return NextResponse.json(
          { error: "Reading progress not found" },
          { status: 404 },
        );
      }

      return NextResponse.json(
        mapDetailRow(row, author.username, viewer?.id === author.id),
      );
    }

    const { data: rows, error } = await db
      .from("reading_progress")
      .select(SELECT_COLS)
      .eq("is_public", true)
      .order("updated_at", { ascending: false })
      .limit(80);
    if (error) throw error;

    type Row = {
      user_id: string;
      set_id: string;
      test_id: string;
      answers: Record<string, string> | null;
      submitted_at: string | null;
      highlights: unknown;
      parts_completed: number | null;
      updated_at: string;
    };

    const visible = ((rows ?? []) as Row[]).filter(hasReviewContent);
    const userIds = [...new Set(visible.map((r) => r.user_id))];
    const names = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: users, error: usersErr } = await db
        .from("auth_users")
        .select("id, username")
        .in("id", userIds);
      if (usersErr) throw usersErr;
      for (const u of users ?? []) {
        names.set(String(u.id), String(u.username ?? ""));
      }
    }

    const list = visible
      .map((r) => ({
        username: names.get(r.user_id) ?? "",
        setId: r.set_id,
        testId: r.test_id,
        partsCompleted: r.parts_completed ?? 0,
        submittedAt: r.submitted_at,
        highlightCount: parseHighlights(r.highlights).length,
        updatedAt: r.updated_at,
      }))
      .filter((r) => r.username);

    return NextResponse.json(list);
  } catch (e) {
    console.error("reading public GET", e);
    return NextResponse.json(
      { error: "Failed to load public reading" },
      { status: 500 },
    );
  }
}

/** Save IELTS reading by username — no login (guest or tutor edit). */
export async function PUT(req: Request) {
  try {
    const body = await req.json();
    const username =
      typeof body?.username === "string" ? body.username.trim() : "";
    const setId = typeof body?.setId === "string" ? body.setId.trim() : "";
    const testId = typeof body?.testId === "string" ? body.testId.trim() : "";
    if (!username || !setId || !testId) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const answersRaw = body?.answers;
    const answersObj =
      answersRaw && typeof answersRaw === "object" && !Array.isArray(answersRaw)
        ? (answersRaw as Record<string, string>)
        : undefined;
    const answers = answersObj ? parseStoredAnswers(answersObj) : undefined;
    const highlights = Array.isArray(body?.highlights)
      ? body.highlights
      : undefined;

    let currentPart = Number(body?.currentPart);
    if (!Number.isFinite(currentPart) || currentPart < 1 || currentPart > 3) {
      currentPart = 1;
    }

    const storedExplanations =
      body?.explanationsByQuestion &&
      typeof body.explanationsByQuestion === "object" &&
      !Array.isArray(body.explanationsByQuestion)
        ? parseStoredExplanationsFromDb(body.explanationsByQuestion)
        : null;
    const storedCorrectAnswers =
      body?.correctAnswers &&
      typeof body.correctAnswers === "object" &&
      !Array.isArray(body.correctAnswers)
        ? parseCorrectAnswersFromDb(body.correctAnswers)
        : null;

    const db = supabaseForUserData();
    const author = await resolvePublicAuthor(db, username);
    if (!author) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const { data: existing } = await db
      .from("reading_progress")
      .select("answers, current_part, highlights, submitted_at, correct_count, total_count, band, parts_completed")
      .eq("user_id", author.id)
      .eq("set_id", setId)
      .eq("test_id", testId)
      .maybeSingle();

    const mergedAnswers =
      answers ??
      parseStoredAnswers(
        (existing?.answers as Record<string, string> | null) ?? {},
      );
    const mergedHighlights =
      highlights ?? parseHighlights(existing?.highlights);
    const partsCompleted = computePartsCompletedBitmask(mergedAnswers);
    const submitted = Boolean(body?.submitted);
    const now = new Date().toISOString();

    const row: Record<string, unknown> = {
      user_id: author.id,
      set_id: setId,
      test_id: testId,
      answers: serializeAnswers(mergedAnswers),
      current_part: currentPart,
      parts_completed: partsCompleted,
      highlights: mergedHighlights,
      is_public: true,
      updated_at: now,
    };

    if (storedExplanations && Object.keys(storedExplanations).length > 0) {
      row.explanations_by_question =
        serializeStoredExplanationsForDb(storedExplanations);
    }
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
    } else if (body?.submitted === false) {
      row.submitted_at = null;
      row.correct_count = null;
      row.total_count = null;
      row.band = null;
      row.explanations_by_question = {};
      row.correct_answers = null;
      row.time_taken_seconds = null;
    } else if (existing?.submitted_at) {
      row.submitted_at = existing.submitted_at;
      row.correct_count = existing.correct_count;
      row.total_count = existing.total_count;
      row.band = existing.band;
    }

    const { error } = await db.from("reading_progress").upsert(row, {
      onConflict: "user_id,set_id,test_id",
    });
    if (error) throw error;

    return NextResponse.json({ ok: true, updatedAt: now });
  } catch (e) {
    console.error("reading public PUT", e);
    return NextResponse.json(
      { error: "Failed to save reading" },
      { status: 500 },
    );
  }
}
