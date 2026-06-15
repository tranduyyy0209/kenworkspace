import { NextResponse } from "next/server";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { speakingCamSets } from "@/lib/speaking-cam-data";
import { hasSpeakingCamContent } from "@/lib/speaking-cam-content";
import {
  camQuestionId,
  camQuestionsFromContent,
} from "@/lib/speaking-cam-questions";
import {
  getSpeakingCamHubStatus,
  type SpeakingCamHubEntry,
} from "@/lib/speaking-cam-hub-progress";
import {
  computeCamPracticeScores,
  parseCamPracticeSessionMeta,
} from "@/lib/speaking-cam-practice-scores";
import { camQuestionHasRecording } from "@/lib/speaking-cam-recording-status";
import {
  camMockSessionId,
} from "@/lib/speaking-cam-mock-session";
import {
  detectCamTestHasMockSession,
  listCamTestQuestionIds,
} from "@/lib/speaking-cam-mock-load";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";
import { supabaseForUserData } from "@/lib/supabase-server";

/** Batch Cam speaking progress for hub list (like writing progress map). */
export async function GET() {
  const db = supabaseForUserData();

  const { data: practiceRows, error: practiceErr } = await db
    .from("ielts_practice")
    .select("question_id,draft,meta,history")
    .like("question_id", "cam:%");

  if (practiceErr) {
    const migration = camQuestionIdMigrationResponse(practiceErr);
    if (migration) return migration;
    throw practiceErr;
  }

  const practiceById = new Map(
    (practiceRows ?? []).map((r) => [String(r.question_id), r]),
  );

  const tests: {
    setId: string;
    testId: string;
    topicName: string;
    totalCount: number;
    mockSessionId: string;
  }[] = [];

  for (const set of speakingCamSets) {
    for (const test of set.tests) {
      if (!hasSpeakingCamContent(set.id, test.id)) continue;
      const content = getSpeakingCamContent(set.id, test.id);
      if (!content) continue;
      const topicName = `${set.examLabel} – ${test.label}`;
      const questions = camQuestionsFromContent(
        set.id,
        test.id,
        content,
        topicName,
      );
      tests.push({
        setId: set.id,
        testId: test.id,
        topicName,
        totalCount: questions.length,
        mockSessionId: camMockSessionId(set.id, test.id),
      });
    }
  }

  const { data: shares, error: shareErr } = await db
    .from("ielts_speaking_shares")
    .select("question_id,audio_path,transcript")
    .like("question_id", "cam:%")
    .eq("is_public", true);
  if (shareErr) {
    const migration = camQuestionIdMigrationResponse(shareErr);
    if (migration) return migration;
    throw shareErr;
  }
  const sharesByQ = new Map(
    (shares ?? []).map((s) => [String(s.question_id), s]),
  );

  function hasRecording(qid: string): boolean {
    return camQuestionHasRecording(practiceById.get(qid), sharesByQ.get(qid));
  }

  const out: SpeakingCamHubEntry[] = tests.map((t) => {
    const content = getSpeakingCamContent(t.setId, t.testId)!;
    const questionIds = listCamTestQuestionIds(t.setId, t.testId, content);

    let recordedCount = 0;
    for (const qid of questionIds) {
      if (hasRecording(qid)) recordedCount += 1;
    }

    const mockRow = practiceById.get(t.mockSessionId);
    const { hasMockSession, mockOverallBand } = detectCamTestHasMockSession({
      mockSessionMeta: mockRow?.meta,
      questionIds,
      practiceById,
      sharesByQ,
      totalCount: t.totalCount,
    });

    const questions = camQuestionsFromContent(
      t.setId,
      t.testId,
      content,
      t.topicName,
    );
    const storedPractice = parseCamPracticeSessionMeta(mockRow?.meta);
    const practiceSummary = computeCamPracticeScores({
      questions,
      practiceById,
      sharesByQ,
      testHasMockSession: hasMockSession,
      storedCompletedAt: storedPractice?.completedAt ?? null,
    });

    const parts: SpeakingCamHubEntry["parts"] = {
      "1": {
        band: practiceSummary.parts["1"].band,
        criteria: practiceSummary.parts["1"].criteria,
      },
      "2": {
        band: practiceSummary.parts["2"].band,
        criteria: practiceSummary.parts["2"].criteria,
      },
      "3": {
        band: practiceSummary.parts["3"].band,
        criteria: practiceSummary.parts["3"].criteria,
      },
    };

    const status = getSpeakingCamHubStatus({
      recordedCount,
      totalCount: t.totalCount,
      hasMockSession,
      mockOverallBand,
      practiceOverallBand: practiceSummary.overallBand,
      practiceComplete: practiceSummary.allScored,
    });

    return {
      setId: t.setId,
      testId: t.testId,
      recordedCount,
      totalCount: t.totalCount,
      hasMockSession,
      mockOverallBand,
      practiceOverallBand: practiceSummary.overallBand,
      practiceComplete: practiceSummary.allScored,
      status,
      parts,
    };
  });

  return NextResponse.json({ tests: out });
}
