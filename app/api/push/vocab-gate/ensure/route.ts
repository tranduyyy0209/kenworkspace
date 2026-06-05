import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { ensureVocabGateForUser } from "@/lib/push/ensure-vocab-gate-for-user";
import { supabaseForUserData } from "@/lib/supabase-server";

/** GET — whether the in-app vocab reminder popup should open now. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = supabaseForUserData();
  try {
    const result = await ensureVocabGateForUser(db, user.id);
    return NextResponse.json(result);
  } catch (e) {
    console.error("vocab-gate ensure", e);
    return NextResponse.json({ error: "Failed to check reminder" }, { status: 500 });
  }
}
