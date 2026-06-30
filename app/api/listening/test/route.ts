import { NextResponse } from "next/server";
import { getListeningTest } from "@/lib/listening-data";
import { getPartContent } from "@/lib/listening-part-content";
import { getBundledListeningEvidenceRows } from "@/lib/listening-answer-store";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId");
  const testId = url.searchParams.get("testId");
  if (!setId || !testId) {
    return NextResponse.json({ error: "Missing setId or testId" }, { status: 400 });
  }
  const testData = getListeningTest(setId, testId);
  if (!testData) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const partContent = getPartContent(setId, testId);
  const evidenceRows = getBundledListeningEvidenceRows(setId, testId);
  return NextResponse.json({ testData, partContent, evidenceRows }, {
    headers: {
      "Cache-Control": "private, max-age=3600",
      "Netlify-CDN-Cache-Control": "no-store",
    },
  });
}
