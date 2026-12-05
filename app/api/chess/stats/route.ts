import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { NO_STORE_HEADERS } from "@/lib/chess/puzzles-api/constants";
import { isStatsTableMissing, listGameStats } from "@/lib/chess/stats/repo";

/** GET /api/chess/stats: every analysed game's stats, newest first. */
export async function GET(req: Request): Promise<NextResponse> {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const games = await listGameStats(user.id);
    return NextResponse.json({ games }, { headers: NO_STORE_HEADERS });
  } catch (e) {
    if (isStatsTableMissing(e)) {
      return NextResponse.json({ games: [], needsMigration: true }, { headers: NO_STORE_HEADERS });
    }
    console.error("[chess/stats]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" }, { status: 500 });
  }
}
