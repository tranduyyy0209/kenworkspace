import "server-only";

import type OpenAI from "openai";
import { parseCamQuestionMeta } from "@/lib/daily-ielts-speaking-part-mark";
import { speakingFeedbackFromAttempt, speakingRewriteFromAttempt, withPartBands, type SpeakingPart } from "@/lib/ielts-speaking-feedback";
import { computeSpeakingFluency, type SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import { judgeSpeaking, type SpeakingBands } from "@/lib/ielts-speaking-judge.server";
import { isJunkSpeakingTranscript } from "@/lib/ielts-speaking-junk";
import { getSpeakingCamContent } from "@/lib/speaking-cam-content";
import { camQuestionsFromContent } from "@/lib/speaking-cam-questions";
import { shareInFlight } from "@/lib/share-in-flight.server";
import { supabaseForUserData } from "@/lib/supabase-server";

type PartQuestion = { questionId: string; questionText: string };
type Attempt = { answer?: string; fluency?: SpeakingFluencyMetrics; feedbackDetail?: unknown } & Record<string, unknown>;

/** A Cambridge part is judged whole: also the questions answered earlier. */
function wholePart(part: SpeakingPart, questions: PartQuestion[]): PartQuestion[] {
  const meta = parseCamQuestionMeta(questions[0]?.questionId ?? "");
  const content = meta && getSpeakingCamContent(meta.setId, meta.testId);
  if (!meta || !content) return questions;
  return camQuestionsFromContent(meta.setId, meta.testId, content, "")
    .filter((q) => q.part === part)
    .map((q) => ({ questionId: q.id, questionText: q.text }));
}

/**
 * Bands for one part, from its newest answers (already transcribed and saved one by one). The
 * part's bands are written into every one of them, so each screen shows the same score.
 * Null when there is nothing to judge.
 */
export async function scoreSpeakingPart(
  openai: OpenAI,
  input: { part: SpeakingPart; questions: PartQuestion[]; wavBase64: string | null; locale: "en" | "vi" },
): Promise<(SpeakingBands & { questionIds: string[] }) | null> {
  const db = supabaseForUserData();
  const questions = wholePart(input.part, input.questions);
  const { data, error } = await db
    .from("ielts_practice")
    .select("question_id,history")
    .in(
      "question_id",
      questions.map((q) => q.questionId),
    );
  if (error) throw error;
  const histories = new Map((data ?? []).map((r) => [r.question_id as string, r.history as Attempt[] | null]));
  const said = questions.flatMap((q) => {
    const last = histories.get(q.questionId)?.[0];
    const answer = last?.answer?.trim();
    if (!last || !answer || isJunkSpeakingTranscript(answer) || !speakingRewriteFromAttempt(last)) return [];
    return [{ ...q, answer, fluency: last.fluency ?? computeSpeakingFluency(answer, answer.split(/\s+/).length / 2) }];
  });
  if (said.length === 0) return null;

  const questionIds = said.map((s) => s.questionId);
  // These very answers were already judged together: the saved bands, no second payment.
  const saved = questionIds.map((id) => speakingFeedbackFromAttempt(histories.get(id)![0]));
  const first = saved[0];
  if (first && saved.every((f) => f && JSON.stringify(f.criteria) === JSON.stringify(first.criteria))) {
    return { criteria: first.criteria, overall_band: first.overall_band, questionIds };
  }

  const takes = questionIds.map((id) => `${id}@${histories.get(id)![0].practicedAt}`).join("|");
  return shareInFlight(`part|${takes}`, async () => {
    const { criteria, overall_band } = await judgeSpeaking(openai, {
      part: input.part,
      answers: said.map((s) => ({ question: s.questionText, answer: s.answer, fluency: s.fluency })),
      wavBase64: input.wavBase64,
      locale: input.locale,
    });

    await Promise.all(
      said.map(async ({ questionId }) => {
        const [last, ...older] = histories.get(questionId)!;
        const { rewrite: _saved, ...attempt } = last;
        const feedbackDetail = withPartBands(speakingRewriteFromAttempt(last)!, { criteria, overall_band });
        const { error: saveError } = await db
          .from("ielts_practice")
          .update({
            history: [
              { ...attempt, overall_band, score: overall_band, feedbackDetail },
              ...older,
            ],
          })
          .eq("question_id", questionId);
        if (saveError) throw saveError;
        // The public page of the answer; the score itself is already saved.
        const { error: shareError } = await db
          .from("ielts_speaking_shares")
          .update({ feedback: feedbackDetail })
          .eq("question_id", questionId);
        if (shareError) console.warn("score-part share", shareError.message);
      }),
    );
    return { criteria, overall_band, questionIds };
  });
}
