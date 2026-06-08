import {
  overallBandFromFeedbacks,
  speakingFeedbackFromAttempt,
} from "@/lib/ielts-speaking-feedback";
import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { signedSpeakingAudioUrl } from "@/lib/ielts-speaking-audio-storage";
import {
  buildCamMockFromRecordings,
  listCamRecordingItems,
} from "@/lib/speaking-cam-mock-backfill";
import {
  camMockSessionId,
  parseCamMockSessionMeta,
  type CamMockConversationTurn,
} from "@/lib/speaking-cam-mock-session";
import {
  camQuestionHasMockRecording,
  parseCamRecordingSource,
} from "@/lib/speaking-cam-recording-status";
import { camQuestionId } from "@/lib/speaking-cam-questions";
import { getSupabaseServiceClient, supabaseForUserData } from "@/lib/supabase-server";
import type { SupabaseClient } from "@supabase/supabase-js";

export type LoadedCamMockSession = {
  setId: string;
  testId: string;
  title: string;
  conversation: CamMockConversationTurn[];
  overallBand: number | null;
  completedAt: string | null;
  fullTranscript: string;
  audioUrl: string | null;
  backfilled: boolean;
  recordedCount?: number;
  audioParts?: { turnId: string; label: string; audioUrl: string | null }[];
};

export function camTestQuestionPrefix(setId: string, testId: string): string {
  return `cam:${setId}:${testId}:`;
}

export function listCamTestQuestionIds(
  setId: string,
  testId: string,
  content: SpeakingPartContent,
): string[] {
  const ids: string[] = [];
  const push = (part: "1" | "2" | "3", list: { number: number }[]) => {
    for (const q of list) {
      ids.push(camQuestionId(setId, testId, part, q.number));
    }
  };
  push("1", content.part1);
  push("2", content.part2);
  push("3", content.part3);
  return ids;
}

export function aggregateMockBandFromQuestions(
  questionIds: string[],
  practiceById: Map<string, { meta?: unknown; history?: unknown }>,
): number | null {
  const feedbacks = [];
  const fallbackBands: number[] = [];
  for (const id of questionIds) {
    const row = practiceById.get(id);
    const history = Array.isArray(row?.history) ? row.history : [];
    const fb = speakingFeedbackFromAttempt(history[0]);
    if (fb) {
      feedbacks.push(fb);
      continue;
    }
    const last = history[0] as
      | { overall_band?: number; score?: number }
      | undefined;
    const band = last?.overall_band ?? last?.score;
    if (typeof band === "number" && Number.isFinite(band)) {
      fallbackBands.push(band);
    }
  }
  if (feedbacks.length > 0) {
    return overallBandFromFeedbacks(feedbacks);
  }
  if (fallbackBands.length === 0) return null;
  const avg = fallbackBands.reduce((a, b) => a + b, 0) / fallbackBands.length;
  return Math.round(avg * 2) / 2;
}

/** Whether this Cam test has a full mock (saved session or backfillable recordings). */
export function detectCamTestHasMockSession(input: {
  mockSessionMeta: unknown;
  questionIds: string[];
  practiceById: Map<
    string,
    { meta?: unknown; history?: unknown; draft?: string | null }
  >;
  sharesByQ: Map<
    string,
    { audio_path?: string | null; transcript?: string | null }
  >;
  totalCount: number;
}): { hasMockSession: boolean; mockOverallBand: number | null } {
  const parsed = parseCamMockSessionMeta(input.mockSessionMeta);
  if (
    parsed &&
    (parsed.conversation.length > 0 ||
      parsed.audioPath ||
      parsed.completedAt)
  ) {
    return {
      hasMockSession: true,
      mockOverallBand: parsed.overallBand,
    };
  }

  const recordedCount = input.questionIds.filter((id) =>
    camQuestionHasMockRecording(
      input.practiceById.get(id),
      input.sharesByQ.get(id),
    ),
  ).length;

  const hasFullMockTagged = input.questionIds.some(
    (id) =>
      parseCamRecordingSource(input.practiceById.get(id)?.meta) === "full_mock",
  );
  const hasPracticeTagged = input.questionIds.some(
    (id) =>
      parseCamRecordingSource(input.practiceById.get(id)?.meta) === "practice",
  );

  const fullMockByCoverage =
    input.totalCount > 0 && recordedCount >= input.totalCount;
  const legacyFullMock =
    !hasPracticeTagged &&
    recordedCount >= Math.min(3, input.totalCount) &&
    (fullMockByCoverage || recordedCount >= 3);

  if (hasFullMockTagged || legacyFullMock) {
    return {
      hasMockSession: true,
      mockOverallBand: aggregateMockBandFromQuestions(
        input.questionIds,
        input.practiceById,
      ),
    };
  }

  return { hasMockSession: false, mockOverallBand: null };
}

export async function signSpeakingAudioPaths(
  storage: SupabaseClient | null,
  paths: string[],
): Promise<Map<string, string>> {
  if (!storage) return new Map();
  const unique = [...new Set(paths.filter(Boolean))];
  const pairs = await Promise.all(
    unique.map(async (path) => {
      const url = await signedSpeakingAudioUrl(storage, path);
      return url ? ([path, url] as const) : null;
    }),
  );
  return new Map(
    pairs.filter((p): p is readonly [string, string] => p != null),
  );
}

export async function fetchCamTestRecordingData(
  setId: string,
  testId: string,
  db = supabaseForUserData(),
) {
  const prefix = camTestQuestionPrefix(setId, testId);
  const [practiceRes, sharesRes, mockSessionRes] = await Promise.all([
    db
      .from("ielts_practice")
      .select("question_id,draft,meta,history")
      .like("question_id", `${prefix}%`),
    db
      .from("ielts_speaking_shares")
      .select("question_id,audio_path,transcript,share_id")
      .like("question_id", `${prefix}%`)
      .eq("is_public", true),
    db
      .from("ielts_practice")
      .select("draft,meta")
      .eq("question_id", camMockSessionId(setId, testId))
      .maybeSingle(),
  ]);

  return {
    practiceRes,
    sharesRes,
    mockSessionRes,
    practiceById: new Map(
      (practiceRes.data ?? [])
        .filter((r) => !String(r.question_id).endsWith(":mock"))
        .map((r) => [String(r.question_id), r]),
    ),
    sharesByQ: new Map(
      (sharesRes.data ?? []).map((s) => [String(s.question_id), s]),
    ),
  };
}

export async function buildBackfilledCamMockSession(input: {
  setId: string;
  testId: string;
  topicName: string;
  content: SpeakingPartContent;
  practiceById: Map<string, { draft?: string | null; meta?: unknown; history?: unknown }>;
  sharesByQ: Map<string, { audio_path?: string | null; transcript?: string | null }>;
}): Promise<LoadedCamMockSession | null> {
  const recordings = listCamRecordingItems(
    input.setId,
    input.testId,
    input.content,
    input.practiceById,
    input.sharesByQ,
    { mockOnly: true },
  );
  if (recordings.length === 0) return null;

  const { conversation, audioParts, recordedCount } = buildCamMockFromRecordings({
    setId: input.setId,
    testId: input.testId,
    content: input.content,
    topicName: input.topicName,
    recordings,
  });

  const storage = getSupabaseServiceClient();
  const signed = await signSpeakingAudioPaths(
    storage,
    audioParts.map((p) => p.audioPath),
  );

  for (const part of audioParts) {
    const url = signed.get(part.audioPath) ?? null;
    const turn = conversation.find((t) => t.id === part.turnId);
    if (turn) turn.audioUrl = url;
  }

  const audioPartsOut = audioParts.map((p) => ({
    turnId: p.turnId,
    label: p.label,
    audioUrl: signed.get(p.audioPath) ?? null,
  }));

  const questionIds = listCamTestQuestionIds(
    input.setId,
    input.testId,
    input.content,
  );
  const mockQuestionIds = questionIds.filter((id) =>
    camQuestionHasMockRecording(
      input.practiceById.get(id),
      input.sharesByQ.get(id),
    ),
  );

  return {
    setId: input.setId,
    testId: input.testId,
    title: input.topicName,
    conversation,
    overallBand: aggregateMockBandFromQuestions(mockQuestionIds, input.practiceById),
    completedAt: null,
    fullTranscript: "",
    audioUrl: null,
    backfilled: true,
    recordedCount,
    audioParts: audioPartsOut.filter((p) => p.audioUrl),
  };
}

/** Load unified mock session (saved :mock row or backfill from per-question recordings). */
export async function loadCamMockSession(
  setId: string,
  testId: string,
  topicName: string,
  content: SpeakingPartContent,
): Promise<LoadedCamMockSession | null> {
  const db = supabaseForUserData();
  const { mockSessionRes, practiceById, sharesByQ } =
    await fetchCamTestRecordingData(setId, testId, db);

  const parsed = parseCamMockSessionMeta(mockSessionRes.data?.meta);
  if (parsed) {
    let audioPath = parsed.audioPath;
    if (!audioPath) {
      audioPath =
        sharesByQ.get(camMockSessionId(setId, testId))?.audio_path ?? null;
    }
    const storage = getSupabaseServiceClient();
    const signed = await signSpeakingAudioPaths(
      storage,
      audioPath ? [audioPath] : [],
    );
    const audioUrl = audioPath ? (signed.get(audioPath) ?? null) : null;

    return {
      setId,
      testId,
      title: topicName,
      conversation: parsed.conversation,
      overallBand: parsed.overallBand,
      completedAt: parsed.completedAt,
      fullTranscript:
        typeof mockSessionRes.data?.draft === "string"
          ? mockSessionRes.data.draft
          : "",
      audioUrl,
      backfilled: false,
    };
  }

  const questionIds = listCamTestQuestionIds(setId, testId, content);
  const { hasMockSession } = detectCamTestHasMockSession({
    mockSessionMeta: mockSessionRes.data?.meta,
    questionIds,
    practiceById,
    sharesByQ,
    totalCount: questionIds.length,
  });

  if (!hasMockSession) {
    return null;
  }

  return buildBackfilledCamMockSession({
    setId,
    testId,
    topicName,
    content,
    practiceById,
    sharesByQ,
  }).then(async (session) => {
    const total = listCamTestQuestionIds(setId, testId, content).length;
    if (
      session?.backfilled &&
      session.recordedCount != null &&
      session.recordedCount >= total
    ) {
      try {
        await persistBackfillMockMeta(session, db);
      } catch (e) {
        console.warn("persistBackfillMockMeta", e);
      }
    }
    return session;
  });
}

function stripTurnAudioUrls(
  turns: CamMockConversationTurn[],
): CamMockConversationTurn[] {
  return turns.map(({ audioUrl: _a, ...turn }) => turn);
}

async function persistBackfillMockMeta(
  session: LoadedCamMockSession,
  db: SupabaseClient = supabaseForUserData(),
): Promise<void> {
  const sessionId = camMockSessionId(session.setId, session.testId);
  const fullTranscript = session.conversation
    .filter((t) => t.role === "candidate")
    .map((t) => t.text.trim())
    .filter(Boolean)
    .join("\n\n");

  const { data: existing } = await db
    .from("ielts_practice")
    .select("history,meta")
    .eq("question_id", sessionId)
    .maybeSingle();

  const parsed = parseCamMockSessionMeta(existing?.meta);
  if (parsed && parsed.conversation.length > 0) return;

  const history = Array.isArray(existing?.history) ? existing.history : [];
  const prevMeta =
    existing?.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
      ? { ...(existing.meta as Record<string, unknown>) }
      : {};

  const completedAt = new Date().toISOString();
  const meta = {
    ...prevMeta,
    mockSession: true,
    mockConversation: stripTurnAudioUrls(session.conversation),
    mockOverallBand: session.overallBand ?? undefined,
    mockCompletedAt: completedAt,
  };

  const { error } = await db.from("ielts_practice").upsert(
    {
      question_id: sessionId,
      draft: fullTranscript,
      history,
      meta,
    },
    { onConflict: "question_id" },
  );
  if (error) throw error;
}

export function getSpeakingCamContentOrThrow(setId: string, testId: string) {
  return getSpeakingCamContent(setId, testId);
}
