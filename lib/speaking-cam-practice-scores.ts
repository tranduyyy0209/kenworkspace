import {
  type SpeakingFeedbackResult,
  type SpeakingPart,
  type SpeakingCriteriaBandAverages,
  averageCriteriaBandsFromFeedbacks,
  overallBandFromParts,
  roundSpeakingBand,
  speakingFeedbackFromAttempt,
} from "@/lib/ielts-speaking-feedback";
import type { SpeakingQuestionWithTopic } from "@/lib/ielts-speaking-storage";
import { camMockSessionId } from "@/lib/speaking-cam-mock-session";
import { camQuestionHasPracticeRecording } from "@/lib/speaking-cam-recording-status";
import type { SupabaseClient } from "@supabase/supabase-js";

type PracticeRow = {
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

type ShareRow = {
  audio_path?: string | null;
  transcript?: string | null;
};

export type CamPracticePartScore = {
  band: number | null;
  scoredCount: number;
  totalCount: number;
  criteria: SpeakingCriteriaBandAverages | null;
};

export type CamPracticeScoreSummary = {
  parts: Record<SpeakingPart, CamPracticePartScore>;
  overallBand: number | null;
  criteriaOverall: SpeakingCriteriaBandAverages | null;
  practiceRecordedCount: number;
  scoredCount: number;
  totalCount: number;
  allRecorded: boolean;
  allScored: boolean;
  completedAt: string | null;
};

function averageBands(bands: number[]): number | null {
  if (bands.length === 0) return null;
  const avg = bands.reduce((sum, b) => sum + b, 0) / bands.length;
  return roundSpeakingBand(avg);
}

function latestPracticeBand(
  practice: PracticeRow | undefined,
): number | null {
  const history = Array.isArray(practice?.history) ? practice.history : [];
  const last = history[0] as
    | { overall_band?: number; score?: number }
    | undefined;
  const band = last?.overall_band ?? last?.score;
  return typeof band === "number" && Number.isFinite(band) ? band : null;
}

/** Per-question practice averages by part; overall when every question is scored. */
export function computeCamPracticeScores(input: {
  questions: SpeakingQuestionWithTopic[];
  practiceById: Map<string, PracticeRow>;
  sharesByQ: Map<string, ShareRow>;
  testHasMockSession: boolean;
  storedCompletedAt?: string | null;
}): CamPracticeScoreSummary {
  const partBands: Record<SpeakingPart, number[]> = { "1": [], "2": [], "3": [] };
  const parts: Record<SpeakingPart, CamPracticePartScore> = {
    "1": { band: null, scoredCount: 0, totalCount: 0, criteria: null },
    "2": { band: null, scoredCount: 0, totalCount: 0, criteria: null },
    "3": { band: null, scoredCount: 0, totalCount: 0, criteria: null },
  };

  const feedbacksByPart: Record<SpeakingPart, SpeakingFeedbackResult[]> = {
    "1": [],
    "2": [],
    "3": [],
  };

  let practiceRecordedCount = 0;
  let scoredCount = 0;
  const totalCount = input.questions.length;
  const sessionFeedbacks: SpeakingFeedbackResult[] = [];

  for (const q of input.questions) {
    const practice = input.practiceById.get(q.id);
    const share = input.sharesByQ.get(q.id);
    parts[q.part].totalCount += 1;

    if (
      !camQuestionHasPracticeRecording(
        practice,
        share,
        input.testHasMockSession,
      )
    ) {
      continue;
    }
    practiceRecordedCount += 1;

    const history = Array.isArray(practice?.history) ? practice.history : [];
    const fb = speakingFeedbackFromAttempt(history[0]);
    if (fb) {
      sessionFeedbacks.push(fb);
      feedbacksByPart[q.part].push(fb);
    }

    const band = fb?.overall_band ?? latestPracticeBand(practice);
    if (band != null) {
      partBands[q.part].push(band);
      parts[q.part].scoredCount += 1;
      scoredCount += 1;
    }
  }

  for (const part of ["1", "2", "3"] as const) {
    parts[part].band = averageBands(partBands[part]);
    parts[part].criteria = averageCriteriaBandsFromFeedbacks(
      feedbacksByPart[part],
    );
  }

  const allRecorded =
    totalCount > 0 && practiceRecordedCount >= totalCount;
  const allScored = totalCount > 0 && scoredCount >= totalCount;
  const overallBand =
    allScored && sessionFeedbacks.length > 0
      ? overallBandFromParts(Object.values(feedbacksByPart))
      : null;
  const criteriaOverall = averageCriteriaBandsFromFeedbacks(sessionFeedbacks);

  return {
    parts,
    overallBand,
    criteriaOverall,
    practiceRecordedCount,
    scoredCount,
    totalCount,
    allRecorded,
    allScored,
    completedAt: allScored
      ? (input.storedCompletedAt ?? null)
      : null,
  };
}

export function parseCamPracticeSessionMeta(meta: unknown): {
  overallBand: number | null;
  partBands: Partial<Record<SpeakingPart, number>>;
  completedAt: string | null;
} | null {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return null;
  const m = meta as Record<string, unknown>;
  if (m.practiceSession !== true) return null;

  const partBands: Partial<Record<SpeakingPart, number>> = {};
  const rawParts = m.practicePartBands;
  if (rawParts && typeof rawParts === "object" && !Array.isArray(rawParts)) {
    for (const part of ["1", "2", "3"] as const) {
      const band = (rawParts as Record<string, unknown>)[part];
      if (typeof band === "number" && Number.isFinite(band)) {
        partBands[part] = band;
      }
    }
  }

  return {
    overallBand:
      typeof m.practiceOverallBand === "number" ? m.practiceOverallBand : null,
    partBands,
    completedAt:
      typeof m.practiceCompletedAt === "string" ? m.practiceCompletedAt : null,
  };
}

/** Persist overall + part averages on the :mock row when all questions are scored. */
export async function persistCamPracticeScoresIfComplete(
  db: SupabaseClient,
  input: {
    setId: string;
    testId: string;
    summary: CamPracticeScoreSummary;
  },
): Promise<CamPracticeScoreSummary> {
  if (!input.summary.allScored || input.summary.overallBand == null) {
    return input.summary;
  }

  const sessionId = camMockSessionId(input.setId, input.testId);
  const { data: existing } = await db
    .from("ielts_practice")
    .select("history,meta,draft")
    .eq("question_id", sessionId)
    .maybeSingle();

  const prevMeta =
    existing?.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
      ? { ...(existing.meta as Record<string, unknown>) }
      : {};

  const parsed = parseCamPracticeSessionMeta(prevMeta);
  const completedAt =
    parsed?.completedAt ??
    input.summary.completedAt ??
    new Date().toISOString();

  const practicePartBands: Partial<Record<SpeakingPart, number>> = {};
  for (const part of ["1", "2", "3"] as const) {
    const band = input.summary.parts[part].band;
    if (band != null) practicePartBands[part] = band;
  }

  const meta = {
    ...prevMeta,
    practiceSession: true,
    practiceOverallBand: input.summary.overallBand,
    practicePartBands,
    practiceCompletedAt: completedAt,
  };

  const { error } = await db.from("ielts_practice").upsert(
    {
      question_id: sessionId,
      draft: typeof existing?.draft === "string" ? existing.draft : "",
      history: Array.isArray(existing?.history) ? existing.history : [],
      meta,
    },
    { onConflict: "question_id" },
  );
  if (error) throw error;

  return { ...input.summary, completedAt };
}
