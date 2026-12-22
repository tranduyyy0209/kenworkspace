import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import {
  fetchCamTestRecordingData,
  getSpeakingCamContentOrThrow,
  loadCamMockSession,
} from "@/lib/speaking-cam-mock-load";
import { loadCamPracticeHistory } from "@/lib/speaking-cam-practice-history";
import {
  deleteCamMockSession,
  deleteCamPracticeAttempt,
  deleteCamPracticeQuestion,
} from "@/lib/speaking-cam-delete-history";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";
import { getSupabaseServiceClient, supabaseForUserData } from "@/lib/supabase-server";

/** Full mock + per-question practice history for one Cam test. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  const meta = getSpeakingCamTest(setId, testId);
  if (!meta) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const content = getSpeakingCamContentOrThrow(setId, testId);
  if (!content) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const topicName = `${meta.set.examLabel} – ${meta.label}`;

  try {
    const { practiceRes, sharesRes, mockSessionRes, practiceById, sharesByQ } =
      await fetchCamTestRecordingData(setId, testId);

    const dbErr =
      practiceRes.error ?? sharesRes.error ?? mockSessionRes.error;
    if (dbErr) {
      const migration = camQuestionIdMigrationResponse(dbErr);
      if (migration) return migration;
      throw dbErr;
    }

    let mockSession = null;
    try {
      mockSession = await loadCamMockSession(setId, testId, topicName, content);
    } catch (mockErr) {
      console.warn("[cam-history] mock session load", mockErr);
    }

    let practiceQuestions: Awaited<ReturnType<typeof loadCamPracticeHistory>> =
      [];
    try {
      practiceQuestions = await loadCamPracticeHistory({
        setId,
        testId,
        topicName,
        content,
        practiceById,
        sharesByQ,
        mockSessionMeta: mockSessionRes.data?.meta,
      });
    } catch (practiceErr) {
      console.warn("[cam-history] practice history load", practiceErr);
    }

    return NextResponse.json({
      mockSession,
      practiceQuestions,
    });
  } catch (err) {
    const migration = camQuestionIdMigrationResponse(err);
    if (migration) return migration;
    throw err;
  }
}

/** Delete one history item: mock session, one question, or one attempt. */
export async function DELETE(req: Request) {
  // Changes shared data with server rights: signed-in users only.
  if (!(await getAuthUser(req))) {
    return NextResponse.json({ error: "Sign in to make this change." }, { status: 401 });
  }
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  const scope = url.searchParams.get("scope")?.trim() ?? "";
  const questionId = url.searchParams.get("questionId")?.trim() ?? "";
  const practicedAt = url.searchParams.get("practicedAt")?.trim() ?? "";

  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  if (!getSpeakingCamTest(setId, testId)) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const db = supabaseForUserData();
  const storage = getSupabaseServiceClient();

  try {
    if (scope === "mock") {
      const result = await deleteCamMockSession(db, storage, { setId, testId });
      return NextResponse.json({ ok: true, scope, ...result });
    }

    if (scope === "question") {
      if (!questionId) {
        return NextResponse.json({ error: "questionId required" }, { status: 400 });
      }
      const result = await deleteCamPracticeQuestion(db, storage, {
        setId,
        testId,
        questionId,
      });
      return NextResponse.json({ ok: true, scope, ...result });
    }

    if (scope === "attempt") {
      if (!questionId || !practicedAt) {
        return NextResponse.json(
          { error: "questionId and practicedAt required" },
          { status: 400 },
        );
      }
      const result = await deleteCamPracticeAttempt(db, storage, {
        setId,
        testId,
        questionId,
        practicedAt,
      });
      return NextResponse.json({ ok: true, scope, ...result });
    }

    return NextResponse.json(
      {
        error:
          "scope required: mock (full test), question (one Cam question), or attempt (one session)",
      },
      { status: 400 },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "delete_failed";
    if (message === "invalid_question" || message === "attempt_not_found") {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    if (message === "question_is_full_mock") {
      return NextResponse.json(
        { error: "Delete the full mock section instead of individual mock answers." },
        { status: 409 },
      );
    }
    const migration = camQuestionIdMigrationResponse(err);
    if (migration) return migration;
    console.error("[cam-history] DELETE", err);
    return NextResponse.json({ error: "delete_failed" }, { status: 500 });
  }
}
