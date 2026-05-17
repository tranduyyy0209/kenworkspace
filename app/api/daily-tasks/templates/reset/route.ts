import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { DEFAULT_DAILY_TASK_TEMPLATES } from "@/lib/daily-task-defaults";

/** POST — wipe the user's templates and re-seed defaults.
 *  Manual tasks the user added are removed in the process. No confirmation
 *  step on the server — the UI handles that. */
export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = supabaseForUserData();

  await db.from("daily_task_templates").delete().eq("user_id", user.id);

  const seeds = DEFAULT_DAILY_TASK_TEMPLATES.map((t) => ({ ...t, user_id: user.id }));
  const { error } = await db.from("daily_task_templates").insert(seeds);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, count: seeds.length });
}
