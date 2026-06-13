import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";

/**
 * Wipe the signed-in user's calendar and related reminder state so they can start fresh.
 */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const db = supabaseForUserData();

    const { count, error: countErr } = await db
      .from("calendar_events")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id);
    if (countErr) throw countErr;

    const { error: evErr } = await db
      .from("calendar_events")
      .delete()
      .eq("user_id", user.id);
    if (evErr) throw evErr;

    const { error: remErr } = await db
      .from("calendar_reminder_sent")
      .delete()
      .eq("user_id", user.id);
    if (remErr) throw remErr;

    const { error: cursorErr } = await db.from("vocab_push_cursor").upsert(
      {
        user_id: user.id,
        word_offset: 0,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (cursorErr && cursorErr.code !== "42P01" && cursorErr.code !== "PGRST205") {
      throw cursorErr;
    }

    return NextResponse.json({ ok: true, deleted: count ?? 0 });
  } catch (e) {
    console.error("calendar reset", e);
    return NextResponse.json({ error: "Failed to reset calendar" }, { status: 500 });
  }
}
