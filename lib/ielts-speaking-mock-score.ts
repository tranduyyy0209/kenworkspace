import {
  formatIeltsBand,
  type SpeakingFeedbackResult,
  type SpeakingPart,
  type SpeakingRewrite,
  type SpeakingCriteriaBandAverages,
  averageCriteriaBandsFromFeedbacks,
  overallBandFromParts,
  roundSpeakingBand,
} from "@/lib/ielts-speaking-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";

export type MockScoreQuestionInput = {
  questionId: string;
  questionText: string;
  part: SpeakingPart;
  progressLabel: string;
  topicName?: string;
  /** Current mock session answer — do not fall back to stored practice rows. */
  sessionAnswer?: boolean;
  transcript?: string;
  audioPath?: string;
};

export type MockScoredQuestion = {
  questionId: string;
  part: SpeakingPart;
  progressLabel: string;
  questionText: string;
  transcript: string;
  overall_band?: number;
  /** From score-mock; `feedback` is this plus the bands of the part. */
  rewrite?: SpeakingRewrite;
  feedback?: SpeakingFeedbackResult;
  fluency?: SpeakingFluencyMetrics;
  shareId?: string;
  audioPath?: string;
  error?: string;
};

export type MockPartScore = {
  band: number;
  questionCount: number;
};

export type MockScoreAggregate = {
  questions: MockScoredQuestion[];
  parts: {
    "1": MockPartScore | null;
    "2": MockPartScore | null;
    "3": MockPartScore | null;
  };
  mockOverallBand: number | null;
  /** Hover tooltip — session average per criterion. */
  criteriaOverall: SpeakingCriteriaBandAverages | null;
  criteriaByPart: Record<SpeakingPart, SpeakingCriteriaBandAverages | null>;
};

function averageBands(bands: number[]): number | null {
  if (bands.length === 0) return null;
  const avg = bands.reduce((sum, b) => sum + b, 0) / bands.length;
  return roundSpeakingBand(avg);
}

export function aggregateMockScores(
  questions: MockScoredQuestion[],
): MockScoreAggregate {
  const byPart: Record<SpeakingPart, number[]> = { "1": [], "2": [], "3": [] };

  for (const q of questions) {
    if (typeof q.overall_band === "number" && Number.isFinite(q.overall_band)) {
      byPart[q.part].push(q.overall_band);
    }
  }

  const parts = {
    "1": bandPart(byPart["1"]),
    "2": bandPart(byPart["2"]),
    "3": bandPart(byPart["3"]),
  };

  const sessionFeedbacks = questions
    .map((q) => q.feedback)
    .filter((f): f is SpeakingFeedbackResult => f != null);

  const mockOverallBand =
    overallBandFromParts(
      (["1", "2", "3"] as const).map((part) =>
        questions.flatMap((q) => (q.part === part && q.feedback ? [q.feedback] : [])),
      ),
    );

  const criteriaOverall = averageCriteriaBandsFromFeedbacks(sessionFeedbacks);
  const criteriaByPart: Record<SpeakingPart, SpeakingCriteriaBandAverages | null> =
    {
      "1": null,
      "2": null,
      "3": null,
    };
  for (const part of ["1", "2", "3"] as const) {
    criteriaByPart[part] = averageCriteriaBandsFromFeedbacks(
      questions
        .filter((q) => q.part === part && q.feedback)
        .map((q) => q.feedback!),
    );
  }

  return {
    questions,
    parts,
    mockOverallBand,
    criteriaOverall,
    criteriaByPart,
  };
}

function bandPart(bands: number[]): MockPartScore | null {
  const band = averageBands(bands);
  if (band == null) return null;
  return { band, questionCount: bands.length };
}

export function formatBandDisplay(band: number | null): string {
  if (band == null) return "—";
  return formatIeltsBand(band);
}

/** Unique recording questions from exam segments (Part 2 = one row per question id). */
export function buildMockScoreInputsFromSegments(
  segments: { question: { id: string; text: string; part: string; topicName?: string }; progressLabel: string; recordsAudio: boolean }[],
): MockScoreQuestionInput[] {
  return uniqueMockQuestionsFromSegments(segments).map((seg) => ({
    questionId: seg.question.id,
    questionText: seg.question.text,
    part: seg.question.part as SpeakingPart,
    progressLabel: seg.progressLabel,
    topicName: seg.question.topicName,
  }));
}

export function uniqueMockQuestionsFromSegments<
  T extends { question: { id: string }; recordsAudio: boolean },
>(segments: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const seg of segments) {
    if (!seg.recordsAudio) continue;
    const id = seg.question.id;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(seg);
  }
  return out;
}

/** Preserve exam order and include every question (failed scores get error rows). */
export function mergeMockScoreResults(
  inputs: MockScoreQuestionInput[],
  scoredById: Map<string, MockScoredQuestion>,
): MockScoredQuestion[] {
  return inputs.map((input) => {
    const hit = scoredById.get(input.questionId);
    if (hit) return hit;
    return {
      questionId: input.questionId,
      part: input.part,
      progressLabel: input.progressLabel,
      questionText: input.questionText,
      transcript: "",
      error: "score_failed",
    };
  });
}

export function recordingQuestionIndexForSegment(
  segments: { recordsAudio: boolean; question: { id: string } }[],
  segmentIndex: number,
): { index: number; total: number } | null {
  const recording = uniqueMockQuestionsFromSegments(segments);
  const total = recording.length;
  const seg = segments[segmentIndex];
  if (!seg?.recordsAudio) return null;
  const idx = recording.findIndex((s) => s.question.id === seg.question.id);
  if (idx < 0) return null;
  return { index: idx + 1, total };
}
