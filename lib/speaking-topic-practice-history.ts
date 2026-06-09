import type { CamPracticeHistoryQuestion } from "@/lib/speaking-cam-practice-history";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import { signSpeakingAudioPaths } from "@/lib/speaking-cam-mock-load";
import { getSupabaseServiceClient } from "@/lib/supabase-server";

type PracticeRow = {
  draft?: string | null;
  meta?: unknown;
  history?: unknown;
};

type ShareRow = {
  audio_path?: string | null;
  transcript?: string | null;
};

type QuestionRow = {
  id: string;
  text: string;
  part: string;
  created_at: string;
};

function partTitle(part: string): string {
  if (part === "1") return "Part 1";
  if (part === "2") return "Part 2";
  return "Part 3";
}

function parseHistoryAttempt(raw: unknown): {
  practicedAt: string;
  overallBand: number | null;
  answer: string;
  audioPath: string | null;
  feedback: CamPracticeHistoryQuestion["attempts"][0]["feedback"];
  fluency?: CamPracticeHistoryQuestion["attempts"][0]["fluency"];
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
      ? (row.feedbackDetail as CamPracticeHistoryQuestion["attempts"][0]["feedback"])
      : null;
  const fluency =
    row.fluency &&
    typeof row.fluency === "object" &&
    !Array.isArray(row.fluency)
      ? (row.fluency as CamPracticeHistoryQuestion["attempts"][0]["fluency"])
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

/** Per-question practice attempts for a custom speaking topic. */
export async function loadTopicPracticeHistory(input: {
  questions: QuestionRow[];
  practiceById: Map<string, PracticeRow>;
  sharesByQ: Map<string, ShareRow>;
}): Promise<CamPracticeHistoryQuestion[]> {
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
      feedback: CamPracticeHistoryQuestion["attempts"][0]["feedback"];
      fluency?: CamPracticeHistoryQuestion["attempts"][0]["fluency"];
    }[];
  }[] = [];

  const byPartCount: Record<string, number> = { "1": 0, "2": 0, "3": 0 };

  for (const q of input.questions) {
    const part = q.part as SpeakingPart;
    byPartCount[part] = (byPartCount[part] ?? 0) + 1;
    const number = byPartCount[part]!;
    const practice = input.practiceById.get(q.id);
    const share = input.sharesByQ.get(q.id);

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
        practice?.meta &&
        typeof practice.meta === "object" &&
        !Array.isArray(practice.meta)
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

    pending.push({
      questionId: q.id,
      part,
      number,
      questionText: q.text,
      label: `${partTitle(part)} · ${number}`,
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
