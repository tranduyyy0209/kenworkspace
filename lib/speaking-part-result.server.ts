import "server-only";
import { db } from "@/lib/ielts-mistakes/db.server";
import {
  overallBandFromFeedbacks,
  speakingFeedbackFromAttempt,
  type SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import { isJunkSpeakingTranscript } from "@/lib/ielts-speaking-junk";
import type { SpeakingPartQuestionResult, SpeakingPartResult } from "@/lib/speaking-part-result";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { camQuestionsFromContent } from "@/lib/speaking-cam-questions";

/**
 * One Speaking part of a Cambridge test as last practised: scoring keeps every answer's
 * feedback in `ielts_practice` (newest attempt first). Null when there is no such test.
 */
export async function loadSpeakingPartResult(
  setId: string,
  testId: string,
  part: SpeakingPart,
): Promise<SpeakingPartResult | null> {
  const content = getSpeakingCamContent(setId, testId);
  if (!content) return null;
  const questions = camQuestionsFromContent(setId, testId, content, "").filter((q) => q.part === part);
  const { data, error } = await db()
    .from("ielts_practice")
    .select("question_id,draft,meta,history")
    .in(
      "question_id",
      questions.map((q) => q.id),
    );
  if (error) throw error;
  const rows = new Map((data ?? []).map((r) => [r.question_id as string, r]));

  const out = questions.map((q): SpeakingPartQuestionResult => {
    const row = rows.get(q.id);
    const meta = (row?.meta ?? {}) as { lastAudioPath?: string; lastTranscript?: string };
    const last = (Array.isArray(row?.history) ? row.history[0] : undefined) as
      | { answer?: string; audioPath?: string }
      | undefined;
    const scored = speakingFeedbackFromAttempt(last);
    // Scored from words the learner never said: that score means nothing.
    const unclear = isJunkSpeakingTranscript((scored ? last?.answer : meta.lastTranscript || row?.draft) ?? "");
    const feedback = unclear ? null : scored;
    const answer = unclear ? "" : (feedback ? last?.answer : meta.lastTranscript || row?.draft)?.trim() ?? "";
    // A newer recording than the scored one: the learner left before it was scored.
    const newer = Boolean(last?.audioPath && meta.lastAudioPath && last.audioPath !== meta.lastAudioPath);
    return {
      questionId: q.id,
      questionText: q.text,
      answer,
      feedback,
      unscored: !unclear && (feedback ? newer : Boolean(answer || meta.lastAudioPath)),
      unclear,
    };
  });
  const feedbacks = out.flatMap((q) => (q.feedback ? [q.feedback] : []));
  return { questions: out, band: overallBandFromFeedbacks(feedbacks) };
}

/**
 * Tick the part in Progress with its band; the learner's own note stays. With `finished` (the
 * whole part was just done) it is ticked even when an answer is missing; otherwise only once
 * every question has a score. Null when it was not ticked.
 */
export async function recordSpeakingPart(
  userId: string,
  input: { setId: string; testId: string; part: SpeakingPart; finished: boolean },
  select: string,
): Promise<{ row: unknown; scored: number; total: number } | null> {
  const { setId, testId } = input;
  const result = await loadSpeakingPartResult(setId, testId, input.part);
  if (!result) return null;
  const total = result.questions.length;
  const scored = result.questions.filter((q) => q.feedback && !q.unscored).length;
  if (scored === 0 || (!input.finished && scored < total)) return null;

  // `note` is left out: an existing one is kept, a new row gets the column's default ('').
  const { data, error } = await db()
    .from("ielts_test_checklist")
    .upsert(
      {
        user_id: userId,
        set_id: setId,
        test_id: testId,
        skill: "speaking",
        part: Number(input.part),
        done: true,
        band: result.band,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,set_id,test_id,skill,part" },
    )
    .select(select)
    .single();
  if (error) throw error;
  return { row: data, scored, total };
}
