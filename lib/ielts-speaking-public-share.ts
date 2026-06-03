import type { SupabaseClient } from "@supabase/supabase-js";
import { generateSpeakingShareId } from "@/lib/ielts-speaking-share-id";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import type { SpeakingFeedbackResult } from "@/lib/ielts-speaking-feedback";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { SpeakingRecordingClip } from "@/lib/ielts-speaking-recordings";

export type SpeakingShareMeta = {
  shareId?: string;
  lastAudioPath?: string;
  lastTranscript?: string;
  selectedRecordingId?: string;
  recordings?: SpeakingRecordingClip[];
};

export async function getPracticeMeta(
  db: SupabaseClient,
  questionId: string,
): Promise<{ draft: string; meta: SpeakingShareMeta }> {
  const { data } = await db
    .from("ielts_practice")
    .select("draft,meta")
    .eq("question_id", questionId)
    .maybeSingle();

  const meta =
    data?.meta && typeof data.meta === "object" && !Array.isArray(data.meta)
      ? (data.meta as SpeakingShareMeta)
      : {};

  return {
    draft: typeof data?.draft === "string" ? data.draft : "",
    meta,
  };
}

export async function upsertSpeakingPublicShare(
  db: SupabaseClient,
  input: {
    questionId: string;
    questionText: string;
    part: SpeakingPart;
    topicName?: string;
    transcript: string;
    audioPath: string;
    durationSec?: number;
    feedback?: SpeakingFeedbackResult | Record<string, never>;
    fluency?: SpeakingFluencyMetrics | null;
    existingShareId?: string | null;
  },
): Promise<{ shareId: string }> {
  const { data: existingRow } = await db
    .from("ielts_speaking_shares")
    .select("share_id,feedback")
    .eq("question_id", input.questionId)
    .maybeSingle();

  const shareId =
    input.existingShareId ??
    existingRow?.share_id ??
    generateSpeakingShareId();

  const feedback =
    input.feedback ??
    (existingRow?.feedback && typeof existingRow.feedback === "object"
      ? existingRow.feedback
      : {});

  const row = {
    share_id: shareId,
    question_id: input.questionId,
    question_text: input.questionText,
    part: input.part,
    topic_name: input.topicName ?? null,
    transcript: input.transcript,
    audio_path: input.audioPath,
    feedback,
    fluency: input.fluency ?? null,
    duration_sec: input.durationSec ?? null,
    is_public: true,
    updated_at: new Date().toISOString(),
  };

  const { error } = await db
    .from("ielts_speaking_shares")
    .upsert(row, { onConflict: "question_id" });

  if (error) throw error;

  return { shareId };
}

export async function persistPracticeDraftAndShare(
  db: SupabaseClient,
  input: {
    questionId: string;
    draft: string;
    shareId: string;
    lastAudioPath?: string;
  },
): Promise<void> {
  const { data: existing } = await db
    .from("ielts_practice")
    .select("history,meta")
    .eq("question_id", input.questionId)
    .maybeSingle();

  const history = Array.isArray(existing?.history) ? existing.history : [];
  const prevMeta =
    existing?.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
      ? (existing.meta as SpeakingShareMeta)
      : {};

  const meta: SpeakingShareMeta = {
    ...prevMeta,
    shareId: input.shareId,
    lastTranscript: input.draft,
    ...(input.lastAudioPath ? { lastAudioPath: input.lastAudioPath } : {}),
  };

  const { error } = await db.from("ielts_practice").upsert(
    {
      question_id: input.questionId,
      draft: input.draft,
      history,
      meta,
    },
    { onConflict: "question_id" },
  );
  if (error) throw error;
}
