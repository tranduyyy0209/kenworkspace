import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolveVocabGateChallenge } from "@/lib/vocab-gate-challenge-server";
import {
  fetchVocabPushGates,
  isMissingVocabPushGateTable,
} from "@/lib/push/vocab-push-gate-db";
import { supabaseForUserData } from "@/lib/supabase-server";

/** GET — current vocab push gate challenge for this user (if any). */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const cardId = url.searchParams.get("cardId")?.trim() || undefined;
  const wordKey = url.searchParams.get("wordKey")?.trim() || undefined;

  const db = supabaseForUserData();
  try {
    const gates = await fetchVocabPushGates(db, [user.id]);
    const row = gates.get(user.id);
    const challenge = await resolveVocabGateChallenge(db, user.id, row, {
      cardId,
      wordKey,
    });

    if (!challenge) {
      return NextResponse.json({ pending: false });
    }

    return NextResponse.json({
      pending: true,
      challenge: {
        ...challenge,
        retrySent: row?.retry_sent,
        firstPushedAt: row?.first_pushed_at,
      },
    });
  } catch (e) {
    if (isMissingVocabPushGateTable(e)) {
      return NextResponse.json(
        {
          error: "Gate not configured",
          hint: "Apply scripts/sql/vocab_push_gate.sql in Supabase",
        },
        { status: 503 },
      );
    }
    console.error("vocab-gate GET", e);
    return NextResponse.json({ error: "Failed to load gate" }, { status: 500 });
  }
}
