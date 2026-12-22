import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { supabaseForUserData } from "@/lib/supabase-server";
import { computeWeeklyReport } from "@/lib/ielts-weekly-report.server";

export const runtime = "nodejs";

/** GET — the signed-in user's last 7 days of IELTS work against the 7 before. */
export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ report: await computeWeeklyReport(supabaseForUserData(), user.id) });
  } catch (e) {
    console.error("weekly-report", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
