import { NextResponse } from "next/server";
import { speakingCamSets } from "@/lib/speaking-cam-data";
import { getSpeakingCamContent, hasSpeakingCamContent } from "@/lib/speaking-cam-content";
import {
  camMockSessionId,
  parseCamMockSessionMeta,
} from "@/lib/speaking-cam-mock-session";
import { camQuestionHasRecording } from "@/lib/speaking-cam-recording-status";
import { listCamTestQuestionIds } from "@/lib/speaking-cam-mock-load";
import {
  getSpeakingCamHubStatus,
} from "@/lib/speaking-cam-hub-progress";
import {
  parseAttemptBand,
  parseAttemptTime,
  type SpeakingHubContinueSession,
  type SpeakingHubRecentRecording,
} from "@/lib/speaking-hub-home";
import { parseTopicMockSessionMeta, topicMockSessionId } from "@/lib/speaking-topic-mock-session";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";
import { supabaseForUserData } from "@/lib/supabase-server";

type PracticeRow = {
  question_id: string;
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

function pushRecent(
  list: SpeakingHubRecentRecording[],
  item: SpeakingHubRecentRecording,
) {
  list.push(item);
}

/** Speaking hub: continue session + recent scored recordings. */
export async function GET() {
  const db = supabaseForUserData();

  const [{ data: topics }, { data: questions }, practiceRes, sharesRes] =
    await Promise.all([
      db.from("ielts_topics").select("id,name").order("created_at", { ascending: false }),
      db.from("ielts_questions").select("id,topic_id,text,part"),
      db.from("ielts_practice").select("question_id,draft,meta,history"),
      db
        .from("ielts_speaking_shares")
        .select("question_id,audio_path,transcript")
        .eq("is_public", true),
    ]);

  if (practiceRes.error) {
    const migration = camQuestionIdMigrationResponse(practiceRes.error);
    if (migration) return migration;
    throw practiceRes.error;
  }
  if (sharesRes.error) {
    const migration = camQuestionIdMigrationResponse(sharesRes.error);
    if (migration) return migration;
    throw sharesRes.error;
  }

  const practiceById = new Map(
    (practiceRes.data ?? []).map((r) => [String(r.question_id), r as PracticeRow]),
  );
  const sharesByQ = new Map(
    (sharesRes.data ?? []).map((s) => [String(s.question_id), s]),
  );

  const recent: SpeakingHubRecentRecording[] = [];
  const continueCandidates: SpeakingHubContinueSession[] = [];

  for (const topic of topics ?? []) {
    const topicId = String(topic.id);
    const topicName = String(topic.name);
    const mockId = topicMockSessionId(topicId);
    const mockRow = practiceById.get(mockId);
    const mockMeta = parseTopicMockSessionMeta(mockRow?.meta);
    if (mockMeta?.completedAt) {
      pushRecent(recent, {
        label: topicName,
        band: mockMeta.overallBand,
        when: null,
        whenIso: mockMeta.completedAt,
        href: `/ielts-speaking/${topicId}`,
        kind: "mock",
      });
    }

    const topicQuestionIds = (questions ?? [])
      .filter((q) => String(q.topic_id) === topicId)
      .map((q) => String(q.id));

    let topicRecorded = 0;
    let topicLastAt: string | null = null;

    for (const qid of topicQuestionIds) {
      const row = practiceById.get(qid);
      const history = Array.isArray(row?.history) ? row.history : [];
      for (const attempt of history) {
        const whenIso = parseAttemptTime(attempt);
        if (!whenIso) continue;
        const band = parseAttemptBand(attempt);
        if (band != null) {
          pushRecent(recent, {
            label: topicName,
            band,
            when: null,
            whenIso,
            href: `/ielts-speaking/${topicId}`,
            kind: "topic",
          });
        }
        if (!topicLastAt || new Date(whenIso).getTime() > new Date(topicLastAt).getTime()) {
          topicLastAt = whenIso;
        }
      }
      if (
        row &&
        camQuestionHasRecording(row, sharesByQ.get(qid)) &&
        !mockMeta?.completedAt
      ) {
        topicRecorded += 1;
      }
    }

    if (topicRecorded > 0 && topicRecorded < topicQuestionIds.length && topicLastAt) {
      continueCandidates.push({
        label: topicName,
        detail: `${topicRecorded}/${topicQuestionIds.length}`,
        href: `/ielts-speaking/${topicId}`,
        updatedAt: topicLastAt,
      });
    }
  }

  for (const set of speakingCamSets) {
    for (const test of set.tests) {
      if (!hasSpeakingCamContent(set.id, test.id)) continue;
      const content = getSpeakingCamContent(set.id, test.id);
      if (!content) continue;

      const label = `${set.examLabel} – ${test.label}`;
      const mockId = camMockSessionId(set.id, test.id);
      const mockRow = practiceById.get(mockId);
      const mockMeta = parseCamMockSessionMeta(mockRow?.meta);
      if (mockMeta?.completedAt) {
        pushRecent(recent, {
          label,
          band: mockMeta.overallBand,
          when: null,
          whenIso: mockMeta.completedAt,
          href: `/ielts-speaking/cam/${set.id}/${test.id}`,
          kind: "mock",
        });
      }

      const questionIds = listCamTestQuestionIds(set.id, test.id, content);
      let recordedCount = 0;
      let lastAt: string | null = null;

      for (const qid of questionIds) {
        const row = practiceById.get(qid);
        const history = Array.isArray(row?.history) ? row.history : [];
        for (const attempt of history) {
          const whenIso = parseAttemptTime(attempt);
          if (!whenIso) continue;
          const band = parseAttemptBand(attempt);
          if (band != null) {
            pushRecent(recent, {
              label,
              band,
              when: null,
              whenIso,
              href: `/ielts-speaking/cam/${set.id}/${test.id}`,
              kind: "cam",
            });
          }
          if (!lastAt || new Date(whenIso).getTime() > new Date(lastAt).getTime()) {
            lastAt = whenIso;
          }
        }
        if (camQuestionHasRecording(row, sharesByQ.get(qid))) {
          recordedCount += 1;
        }
      }

      const status = getSpeakingCamHubStatus({
        recordedCount,
        totalCount: questionIds.length,
        hasMockSession: Boolean(mockMeta),
        mockOverallBand: mockMeta?.overallBand ?? null,
      });

      if (status === "in_progress" && lastAt) {
        continueCandidates.push({
          label,
          detail: `${recordedCount}/${questionIds.length}`,
          href: `/ielts-speaking/cam/${set.id}/${test.id}`,
          updatedAt: lastAt,
        });
      }
    }
  }

  recent.sort(
    (a, b) => new Date(b.whenIso).getTime() - new Date(a.whenIso).getTime(),
  );

  const seen = new Set<string>();
  const dedupedRecent: SpeakingHubRecentRecording[] = [];
  for (const row of recent) {
    const key = `${row.label}|${row.whenIso}|${row.band ?? "na"}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dedupedRecent.push(row);
    if (dedupedRecent.length >= 8) break;
  }

  continueCandidates.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  );

  return NextResponse.json({
    continueSession: continueCandidates[0] ?? null,
    recentRecordings: dedupedRecent,
  });
}
