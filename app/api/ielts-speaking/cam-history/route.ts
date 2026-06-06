import { NextResponse } from "next/server";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import {
  camTestQuestionPrefix,
  collectCamTestAudioPaths,
} from "@/lib/speaking-cam-clear-history";
import {
  fetchCamTestRecordingData,
  getSpeakingCamContentOrThrow,
  loadCamMockSession,
} from "@/lib/speaking-cam-mock-load";
import { loadCamPracticeHistory } from "@/lib/speaking-cam-practice-history";
import { SPEAKING_AUDIO_BUCKET } from "@/lib/ielts-speaking-audio-storage";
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

/** Delete all saved answers + mock session for one Cam test. */
export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  if (!getSpeakingCamTest(setId, testId)) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const prefix = camTestQuestionPrefix(setId, testId);
  const db = supabaseForUserData();

  const [practiceRes, sharesRes] = await Promise.all([
    db
      .from("ielts_practice")
      .select("question_id,meta,history")
      .like("question_id", `${prefix}%`),
    db
      .from("ielts_speaking_shares")
      .select("question_id,audio_path")
      .like("question_id", `${prefix}%`),
  ]);

  const dbErr = practiceRes.error ?? sharesRes.error;
  if (dbErr) {
    const migration = camQuestionIdMigrationResponse(dbErr);
    if (migration) return migration;
    throw dbErr;
  }

  const audioPaths = collectCamTestAudioPaths({
    practiceRows: practiceRes.data ?? [],
    shareRows: sharesRes.data ?? [],
  });

  const storage = getSupabaseServiceClient();
  if (storage && audioPaths.length > 0) {
    const batchSize = 100;
    for (let i = 0; i < audioPaths.length; i += batchSize) {
      const batch = audioPaths.slice(i, i + batchSize);
      const { error } = await storage.storage
        .from(SPEAKING_AUDIO_BUCKET)
        .remove(batch);
      if (error) {
        console.warn("[cam-history] storage remove:", error.message);
      }
    }
  }

  const [practiceDel, sharesDel] = await Promise.all([
    db.from("ielts_practice").delete().like("question_id", `${prefix}%`),
    db.from("ielts_speaking_shares").delete().like("question_id", `${prefix}%`),
  ]);

  const delErr = practiceDel.error ?? sharesDel.error;
  if (delErr) {
    const migration = camQuestionIdMigrationResponse(delErr);
    if (migration) return migration;
    throw delErr;
  }

  return NextResponse.json({
    ok: true,
    deletedPractice: practiceRes.data?.length ?? 0,
    deletedShares: sharesRes.data?.length ?? 0,
    deletedAudio: audioPaths.length,
  });
}
