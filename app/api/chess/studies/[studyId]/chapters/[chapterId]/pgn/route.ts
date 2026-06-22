import { NextResponse } from "next/server";

import { fetchLichessChapterPgn } from "@/lib/chess/lichess-studies/lichess-fetch";
import { isChapterId, isStudyId } from "@/lib/chess/lichess-studies/parse-study-pgn";

const CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
};

/** GET /api/chess/studies/:studyId/chapters/:chapterId/pgn */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ studyId: string; chapterId: string }> },
): Promise<NextResponse> {
  const { studyId, chapterId } = await ctx.params;
  if (!isStudyId(studyId) || !isChapterId(chapterId)) {
    return NextResponse.json({ error: "Invalid study or chapter id" }, { status: 400 });
  }

  try {
    const pgn = await fetchLichessChapterPgn(studyId, chapterId);
    return new NextResponse(pgn, {
      status: 200,
      headers: {
        ...CACHE_HEADERS,
        "Content-Type": "application/x-chess-pgn; charset=utf-8",
      },
    });
  } catch {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }
}
