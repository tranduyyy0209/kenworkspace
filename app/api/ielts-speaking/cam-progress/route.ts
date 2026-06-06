import { NextResponse } from "next/server";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { camQuestionsFromContent } from "@/lib/speaking-cam-questions";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";
import {
  camQuestionHasPracticeRecording,
  camQuestionHasRecording,
} from "@/lib/speaking-cam-recording-status";
import {
  detectCamTestHasMockSession,
  fetchCamTestRecordingData,
  listCamTestQuestionIds,
} from "@/lib/speaking-cam-mock-load";
import {
  computeCamPracticeScores,
  parseCamPracticeSessionMeta,
  persistCamPracticeScoresIfComplete,
} from "@/lib/speaking-cam-practice-scores";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Batch progress + share ids for all questions in a Cam test. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  const topicName = url.searchParams.get("topicName")?.trim() ?? "";

  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  const content = getSpeakingCamContent(setId, testId);
  if (!content) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const questions = camQuestionsFromContent(
    setId,
    testId,
    content,
    topicName || `${setId} ${testId}`,
  );
  const ids = questions.map((q) => q.id);
  if (ids.length === 0) {
    return NextResponse.json({ questions: [], byQuestionId: {} });
  }

  try {
    const { practiceRes, sharesRes, mockSessionRes, practiceById, sharesByQ } =
      await fetchCamTestRecordingData(setId, testId, supabaseForUserData());

    const dbErr = practiceRes.error ?? sharesRes.error ?? mockSessionRes.error;
    if (dbErr) {
      const migration = camQuestionIdMigrationResponse(dbErr);
      if (migration) return migration;
      throw dbErr;
    }

    const questionIds = listCamTestQuestionIds(setId, testId, content);
    const { hasMockSession: testHasMockSession } = detectCamTestHasMockSession({
      mockSessionMeta: mockSessionRes.data?.meta,
      questionIds,
      practiceById,
      sharesByQ,
      totalCount: ids.length,
    });

    const byQuestionId: Record<
      string,
      {
        draft: string;
        shareId?: string;
        lastAudioPath?: string;
        overallBand?: number;
        hasRecording: boolean;
        hasPracticeRecording: boolean;
      }
    > = {};

    for (const id of ids) {
      byQuestionId[id] = {
        draft: "",
        hasRecording: false,
        hasPracticeRecording: false,
      };
    }

    for (const row of practiceRes.data ?? []) {
      if (String(row.question_id).endsWith(":mock")) continue;
      const meta =
        row.meta && typeof row.meta === "object" && !Array.isArray(row.meta)
          ? (row.meta as { shareId?: string; lastAudioPath?: string })
          : {};
      const history = Array.isArray(row.history) ? row.history : [];
      const last = history[0] as
        | { overall_band?: number; score?: number }
        | undefined;
      byQuestionId[row.question_id] = {
        draft: typeof row.draft === "string" ? row.draft : "",
        shareId: meta.shareId,
        lastAudioPath: meta.lastAudioPath,
        overallBand: last?.overall_band ?? last?.score,
        hasRecording: Boolean(meta.lastAudioPath),
        hasPracticeRecording: false,
      };
    }

    for (const id of ids) {
      const practice = practiceById.get(id);
      const share = sharesByQ.get(id);
      const cur = byQuestionId[id]!;
      const hasRecording = camQuestionHasRecording(practice, share);
      byQuestionId[id] = {
        ...cur,
        shareId: share?.share_id ?? cur.shareId,
        draft:
          (typeof share?.transcript === "string" && share.transcript.trim()) ||
          cur.draft,
        hasRecording,
        hasPracticeRecording: camQuestionHasPracticeRecording(
          practice,
          share,
          testHasMockSession,
        ),
      };
    }

    const storedPractice = parseCamPracticeSessionMeta(mockSessionRes.data?.meta);
    let practiceScores = computeCamPracticeScores({
      questions,
      practiceById,
      sharesByQ,
      testHasMockSession,
      storedCompletedAt: storedPractice?.completedAt ?? null,
    });

    if (practiceScores.allScored) {
      try {
        practiceScores = await persistCamPracticeScoresIfComplete(
          supabaseForUserData(),
          { setId, testId, summary: practiceScores },
        );
      } catch (e) {
        console.warn("[cam-progress] persist practice scores", e);
      }
    }

    return NextResponse.json({
      setId,
      testId,
      testHasMockSession,
      practiceScores,
      questions: questions.map((q) => ({
        id: q.id,
        part: q.part,
        text: q.text,
        number: Number.parseInt(q.id.split(":q").pop() ?? "0", 10),
      })),
      byQuestionId,
    });
  } catch (err) {
    const migration = camQuestionIdMigrationResponse(err);
    if (migration) return migration;
    throw err;
  }
}
