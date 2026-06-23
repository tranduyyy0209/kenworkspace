import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { ensureVocabGateForUser } from "@/lib/push/ensure-vocab-gate-for-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { VOCAB_AI_DAILY_TARGET } from "@/lib/vocab-ai-daily";

/** GET — whether the in-app vocab reminder popup should open now. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = supabaseForUserData();
  try {
    const force = new URL(req.url).searchParams.get("force") === "1";
    const result = await ensureVocabGateForUser(db, user.id, { force });
    return NextResponse.json(result);
  } catch (e) {
    console.error("vocab-gate ensure", e);
    // Background poll — never block the app shell with 500s when Supabase is slow/unreachable.
    return NextResponse.json({
      shouldShowPopup: false,
      pending: false,
      dailyComplete: false,
      quietHours: false,
      reminderCount: 0,
      reminderTarget: VOCAB_AI_DAILY_TARGET,
      degraded: true,
    });
  }
}
