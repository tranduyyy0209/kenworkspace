import { NextResponse } from "next/server";

import { fetchLichessStudiesByUsername } from "@/lib/chess/lichess-studies/lichess-fetch";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
};

/** GET /api/chess/studies/by/:username — public studies on Lichess (NDJSON → JSON). */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ username: string }> },
): Promise<NextResponse> {
  const { username } = await ctx.params;
  const name = username.trim();
  if (!name || name.length > 64) {
    return NextResponse.json({ error: "Invalid username" }, { status: 400 });
  }

  try {
    const items = await fetchLichessStudiesByUsername(name);
    return NextResponse.json(items, { headers: CACHE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Failed to reach Lichess" }, { status: 502 });
  }
}
