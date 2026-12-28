import { NextResponse } from "next/server";
import { openAiAccessDeniedResponse, userHasOpenAiAccess } from "@/lib/openai-feature-access";
import { z } from "zod";
import { checkFlashcardSentence } from "@/lib/flashcard-check-sentence-server";
import {
  honorAppliedModelCorrection,
  sentenceCheckPassesPractice,
} from "@/lib/flashcard-sentence-feedback";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  completeVocabPushGatePass,
  fetchVocabPushGates,
  isMissingVocabPushGateTable,
} from "@/lib/push/vocab-push-gate-db";
import { incrementVocabReminderOnPass } from "@/lib/push/increment-vocab-reminder-server";
import { recordVocabReview } from "@/lib/push/vocab-word-reviews";
import { VOCAB_AI_DAILY_TARGET } from "@/lib/vocab-ai-daily";
import { supabaseForUserData } from "@/lib/supabase-server";
import { resolveVocabGateChallenge } from "@/lib/vocab-gate-challenge-server";

const bodySchema = z.object({
  sentence: z.string().min(3).max(1200),
  expectedCorrection: z.string().min(1).max(1200).optional(),
  definition: z.string().max(2000).optional(),
  /** The word actually shown in the popup (e.g. user clicked a flashcard). */
  cardId: z.string().max(200).optional(),
  wordKey: z.string().max(400).optional(),
});

/** POST — check sentence for pending gate word; advance queue on `good`. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!userHasOpenAiAccess(user.username)) return openAiAccessDeniedResponse();

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Grammar check unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const db = supabaseForUserData();

  let gates;
  try {
    gates = await fetchVocabPushGates(db, [user.id]);
  } catch (e) {
    if (isMissingVocabPushGateTable(e)) {
      return NextResponse.json(
        { error: "Gate not configured" },
        { status: 503 },
      );
    }
    throw e;
  }

  const gate = gates.get(user.id);
  const hints = {
    cardId: body.cardId?.trim() || undefined,
    wordKey: body.wordKey?.trim() || undefined,
  };
  const challenge = await resolveVocabGateChallenge(db, user.id, gate, hints);
  if (!challenge) {
    return NextResponse.json(
      { error: "No pending vocabulary challenge" },
      { status: 404 },
    );
  }
  /** Only clear/advance the scheduled gate when the user answered that word. */
  const answersScheduledGate =
    !!gate && gate.word_key === challenge.wordKey;

  try {
    const raw = await checkFlashcardSentence({
      word: challenge.word,
      sentence: body.sentence,
      definition: body.definition?.trim() || challenge.definition,
    });
    const result = honorAppliedModelCorrection(
      body.sentence,
      body.expectedCorrection,
      raw,
    );

    const passed = sentenceCheckPassesPractice(result.status);
    await recordVocabReview(db, user.id, challenge.wordKey, passed ? "right" : "wrong", answersScheduledGate);
    let reminderCount: number | undefined;
    let reminderTarget: number | undefined;
    let reminderCompleted: boolean | undefined;
    if (passed) {
      if (answersScheduledGate) {
        await completeVocabPushGatePass(db, user.id);
      }
      const counter = await incrementVocabReminderOnPass(db, user.id);
      reminderCount = counter.value;
      reminderCompleted = counter.completed;
      reminderTarget = VOCAB_AI_DAILY_TARGET;
    }

    return NextResponse.json({
      ...result,
      gatePassed: passed,
      nextWordAfterMinutes: passed ? 15 : null,
      reminderCount,
      reminderTarget,
      reminderCompleted,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "missing_openai_key") {
      return NextResponse.json(
        { error: "Grammar check unavailable (missing API key)" },
        { status: 503 },
      );
    }
    console.error("vocab-gate submit", e);
    const status = (e as { status?: number } | null)?.status;
    if (status === 429) {
      return NextResponse.json(
        { error: "OpenAI: out of credits / rate limited — check billing" },
        { status: 503 },
      );
    }
    const detail =
      e instanceof Error
        ? e.message.slice(0, 300)
        : typeof e === "object" && e && "message" in e
          ? String((e as { message: unknown }).message).slice(0, 300)
          : undefined;
    return NextResponse.json(
      { error: "Grammar check failed", detail },
      { status: 500 },
    );
  }
}
