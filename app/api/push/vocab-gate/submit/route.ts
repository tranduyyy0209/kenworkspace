import { NextResponse } from "next/server";
import { z } from "zod";
import { checkFlashcardSentence } from "@/lib/flashcard-check-sentence-server";
import { sentenceCheckPassesPractice } from "@/lib/flashcard-sentence-feedback";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  completeVocabPushGatePass,
  fetchVocabPushGates,
  isMissingVocabPushGateTable,
} from "@/lib/push/vocab-push-gate-db";
import { bumpVocabPushOffset } from "@/lib/push/send-vocab-reminder";
import { supabaseForUserData } from "@/lib/supabase-server";

const bodySchema = z.object({
  sentence: z.string().min(3).max(1200),
});

/** POST — check sentence for pending gate word; advance queue on `good`. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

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
  if (!gate) {
    return NextResponse.json(
      { error: "No pending vocabulary challenge" },
      { status: 404 },
    );
  }

  try {
    const result = await checkFlashcardSentence({
      word: gate.word,
      sentence: body.sentence,
      definition: gate.definition,
    });

    const passed = sentenceCheckPassesPractice(result.status);
    if (passed) {
      await completeVocabPushGatePass(db, user.id, () =>
        bumpVocabPushOffset(db, user.id, 1),
      );
    }

    return NextResponse.json({
      ...result,
      gatePassed: passed,
      nextWordAfterMinutes: passed ? 15 : null,
    });
  } catch (e) {
    if (e instanceof Error && e.message === "missing_openai_key") {
      return NextResponse.json(
        { error: "Grammar check unavailable (missing API key)" },
        { status: 503 },
      );
    }
    console.error("vocab-gate submit", e);
    return NextResponse.json({ error: "Grammar check failed" }, { status: 500 });
  }
}
