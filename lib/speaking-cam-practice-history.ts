import type { SpeakingPartContent } from "@/lib/speaking-cam-content";
import type {
  SpeakingFeedbackResult,
  SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import { camQuestionHasPracticeRecording } from "@/lib/speaking-cam-recording-status";
import { camQuestionsFromContent } from "@/lib/speaking-cam-questions";
import {
  detectCamTestHasMockSession,
  signSpeakingAudioPaths,
} from "@/lib/speaking-cam-mock-load";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

export type CamPracticeHistoryAttempt = {
  practicedAt: string;
  overallBand: number | null;
  answer: string;
  audioUrl: string | null;
  feedback: SpeakingFeedbackResult | null;
  fluency?: SpeakingFluencyMetrics;
};

export type CamPracticeHistoryQuestion = {
  questionId: string;
  part: SpeakingPart;
  number: number;
  questionText: string;
  label: string;
  attempts: CamPracticeHistoryAttempt[];
};

type PracticeRow = {
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

type ShareRow = {
  audio_path?: string | null;
  transcript?: string | null;
};

function camQuestionNumber(questionId: string): number {
  const match = /:q(\d+)$/.exec(questionId);
  return match ? Number.parseInt(match[1]!, 10) : 1;
}

function parseHistoryAttempt(raw: unknown): {
  practicedAt: string;
  overallBand: number | null;
  answer: string;
  audioPath: string | null;
  feedback: SpeakingFeedbackResult | null;
  fluency?: SpeakingFluencyMetrics;
} | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  if (typeof row.answer !== "string" || typeof row.practicedAt !== "string") {
    return null;
  }
  const bandRaw = row.overall_band ?? row.score;
  const overallBand =
    typeof bandRaw === "number" && Number.isFinite(bandRaw) ? bandRaw : null;
  const audioPath =
    typeof row.audioPath === "string" && row.audioPath.trim()
      ? row.audioPath.trim()
      : null;
  const feedback =
    row.feedbackDetail &&
    typeof row.feedbackDetail === "object" &&
    !Array.isArray(row.feedbackDetail)
      ? (row.feedbackDetail as SpeakingFeedbackResult)
      : null;
  const fluency =
    row.fluency &&
    typeof row.fluency === "object" &&
    !Array.isArray(row.fluency)
      ? (row.fluency as SpeakingFluencyMetrics)
      : undefined;

  return {
    practicedAt: row.practicedAt,
    overallBand,
    answer: row.answer,
    audioPath,
    feedback,
    fluency,
  };
}

/** Per-question practice attempts for one Cam test (excludes full-mock-only rows). */
export async function loadCamPracticeHistory(input: {
  setId: string;
  testId: string;
  topicName: string;
  content: SpeakingPartContent;
  practiceById: Map<string, PracticeRow>;
  sharesByQ: Map<string, ShareRow>;
  mockSessionMeta: unknown;
}): Promise<CamPracticeHistoryQuestion[]> {
  const questions = camQuestionsFromContent(
    input.setId,
    input.testId,
    input.content,
    input.topicName,
  );
  const questionIds = questions.map((q) => q.id);

  const { hasMockSession: testHasMockSession } = detectCamTestHasMockSession({
    mockSessionMeta: input.mockSessionMeta,
    questionIds,
    practiceById: input.practiceById,
    sharesByQ: input.sharesByQ,
    totalCount: questionIds.length,
  });

  const audioPaths: string[] = [];
  const pending: {
    questionId: string;
    part: SpeakingPart;
    number: number;
    questionText: string;
    label: string;
    attempts: {
      practicedAt: string;
      overallBand: number | null;
      answer: string;
      audioPath: string | null;
      feedback: SpeakingFeedbackResult | null;
      fluency?: SpeakingFluencyMetrics;
    }[];
  }[] = [];

  for (const q of questions) {
    const practice = input.practiceById.get(q.id);
    const share = input.sharesByQ.get(q.id);
    if (
      !camQuestionHasPracticeRecording(practice, share, testHasMockSession)
    ) {
      continue;
    }

    const history = Array.isArray(practice?.history) ? practice.history : [];
    let attempts = history
      .map(parseHistoryAttempt)
      .filter((a): a is NonNullable<typeof a> => a != null)
      .sort(
        (a, b) =>
          new Date(b.practicedAt).getTime() - new Date(a.practicedAt).getTime(),
      );

    if (attempts.length === 0) {
      const draft =
        (typeof share?.transcript === "string" && share.transcript.trim()) ||
        (typeof practice?.draft === "string" ? practice.draft.trim() : "");
      const meta =
        practice?.meta && typeof practice.meta === "object" && !Array.isArray(practice.meta)
          ? (practice.meta as { lastAudioPath?: string; lastTranscript?: string })
          : {};
      const answer = draft || meta.lastTranscript?.trim() || "";
      const audioPath =
        (typeof meta.lastAudioPath === "string" && meta.lastAudioPath.trim()) ||
        (typeof share?.audio_path === "string" ? share.audio_path.trim() : "") ||
        null;
      if (answer || audioPath) {
        attempts = [
          {
            practicedAt: new Date(0).toISOString(),
            overallBand: null,
            answer: answer || "…",
            audioPath,
            feedback: null,
          },
        ];
      }
    }

    if (attempts.length === 0) continue;

    for (const attempt of attempts) {
      if (attempt.audioPath) audioPaths.push(attempt.audioPath);
    }

    const number = camQuestionNumber(q.id);
    pending.push({
      questionId: q.id,
      part: q.part,
      number,
      questionText: q.text,
      label: `Part ${q.part} · ${number}`,
      attempts,
    });
  }

  const storage = getSupabaseServiceClient();
  const signed = await signSpeakingAudioPaths(storage, audioPaths);

  return pending.map((entry) => ({
    questionId: entry.questionId,
    part: entry.part,
    number: entry.number,
    questionText: entry.questionText,
    label: entry.label,
    attempts: entry.attempts.map((a) => ({
      practicedAt: a.practicedAt,
      overallBand: a.overallBand,
      answer: a.answer,
      audioUrl: a.audioPath ? signed.get(a.audioPath) ?? null : null,
      feedback: a.feedback,
      fluency: a.fluency,
    })),
  }));
}
