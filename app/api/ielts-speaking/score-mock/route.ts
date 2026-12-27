import { NextResponse } from "next/server";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import type { MockScoredQuestion } from "@/lib/ielts-speaking-mock-score";
import {
  aggregateMockScores,
  type MockScoreQuestionInput,
} from "@/lib/ielts-speaking-mock-score";
import { getPracticeMeta } from "@/lib/ielts-speaking-public-share";
import { scoreSpeakingAnswer } from "@/lib/ielts-speaking-score-answer";
import { SpeakingNoSpeechError } from "@/lib/ielts-speaking-transcribe";
import { supabaseForUserData } from "@/lib/supabase-server";

export const maxDuration = 300;

const bodySchema = z.object({
  locale: z.enum(["en", "vi"]).optional(),
  questions: z
    .array(
      z.object({
        questionId: z.string().min(1).max(120),
        questionText: z.string().min(1).max(8000),
        part: z.enum(["1", "2", "3"]),
        progressLabel: z.string().max(80),
        topicName: z.string().max(200).optional(),
        /** When true, score only the payload below — never reuse stored practice. */
        sessionAnswer: z.boolean().optional(),
        transcript: z.string().max(24_000).optional(),
        audioPath: z.string().max(512).optional(),
      }),
    )
    .min(1)
    .max(20),
});

async function runPool<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}

export async function POST(req: Request) {
  const openAiUser = await requireOpenAiUser(req);
  if (openAiUser instanceof NextResponse) return openAiUser;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Speaking feedback unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { questions, locale = "en" } = parsed.data;
  const openai = createOpenAI({ apiKey });
  const db = supabaseForUserData();

  const scored = await runPool(questions, 2, async (q: MockScoreQuestionInput) => {
    const row: MockScoredQuestion = {
      questionId: q.questionId,
      part: q.part,
      progressLabel: q.progressLabel,
      questionText: q.questionText,
      transcript: "",
    };

    try {
      let transcript: string;
      let audioPath: string;

      if (q.sessionAnswer === true) {
        transcript = q.transcript?.trim() ?? "";
        audioPath = q.audioPath?.trim() ?? "";
      } else {
        const { draft, meta } = await getPracticeMeta(db, q.questionId);
        transcript =
          q.transcript?.trim() ||
          draft.trim() ||
          meta.lastTranscript?.trim() ||
          "";
        audioPath =
          q.audioPath?.trim() || meta.lastAudioPath?.trim() || "";
      }

      if (!transcript && !audioPath) {
        row.error = "no_answer";
        return row;
      }

      const result = await scoreSpeakingAnswer(openai, {
        questionId: q.questionId,
        question: q.questionText,
        part: q.part,
        topicName: q.topicName,
        transcript: transcript || undefined,
        audioPath: audioPath || undefined,
        locale,
        persist: true,
      });

      row.transcript = result.transcript;
      row.overall_band = result.feedback.overall_band;
      row.feedback = result.feedback;
      row.fluency = result.fluency;
      row.shareId = result.shareId;
      row.audioPath = result.audioPath;
    } catch (err) {
      console.error("score-mock question", q.questionId, err);
      row.error =
        err instanceof SpeakingNoSpeechError || (err instanceof Error && err.message === "transcript_required")
          ? "no_answer"
          : "score_failed";
    }

    return row;
  });

  const aggregate = aggregateMockScores(scored);

  return NextResponse.json({
    ...aggregate,
    scoredCount: scored.filter((s) => s.overall_band != null).length,
    totalCount: scored.length,
  });
}
