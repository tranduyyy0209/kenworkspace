import { NextResponse } from "next/server";

import { fetchLichessStudyPgn } from "@/lib/chess/lichess-studies/lichess-fetch";
import { isStudyId } from "@/lib/chess/lichess-studies/parse-study-pgn";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
};

/** GET /api/chess/studies/:studyId/pgn — full public study export from Lichess. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ studyId: string }> },
): Promise<NextResponse> {
  const { studyId } = await ctx.params;
  if (!isStudyId(studyId)) {
    return NextResponse.json({ error: "Invalid study id" }, { status: 400 });
  }

  try {
    const pgn = await fetchLichessStudyPgn(studyId);
    return new NextResponse(pgn, {
      status: 200,
      headers: {
        ...CACHE_HEADERS,
        "Content-Type": "application/x-chess-pgn; charset=utf-8",
      },
    });
  } catch {
    return NextResponse.json({ error: "Study not found or not public" }, { status: 404 });
  }
}
