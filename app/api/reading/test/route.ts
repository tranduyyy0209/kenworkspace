import { NextResponse } from "next/server";
import { getReadingTest } from "@/lib/reading-data";
import { getReadingContent } from "@/lib/reading-content";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId");
  const testId = url.searchParams.get("testId");
  if (!setId || !testId) {
    return NextResponse.json({ error: "Missing setId or testId" }, { status: 400 });
  }
  const data = getReadingTest(setId, testId);
  if (!data) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const content = getReadingContent(setId, testId);
  return NextResponse.json({ data, content });
}
