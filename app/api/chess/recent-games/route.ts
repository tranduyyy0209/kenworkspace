import { NextResponse } from "next/server";

import { fetchUnpublishedGames } from "@/lib/chess/analysis/chess-com-recent.server";

// Live games Chess.com's public API has not published yet (it lags by hours).
// GET ?username=…&afterId=… → { games: ChessComGame[] }, newest first.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const username = (url.searchParams.get("username") ?? "").trim();
  const afterId = Number(url.searchParams.get("afterId") ?? 0) || 0;
  if (!/^[A-Za-z0-9_-]{1,50}$/.test(username)) {
    return NextResponse.json({ error: "username required" }, { status: 400 });
  }
  const games = await fetchUnpublishedGames(username, afterId, req.signal);
  return NextResponse.json({ games }, { headers: { "Cache-Control": "no-store" } });
}
