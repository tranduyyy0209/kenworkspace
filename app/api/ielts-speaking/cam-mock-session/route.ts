import { NextResponse } from "next/server";
import { getSpeakingCamTest } from "@/lib/speaking-cam-data";
import { getSpeakingCamContentOrThrow, loadCamMockSession } from "@/lib/speaking-cam-mock-load";
import { camQuestionIdMigrationResponse } from "@/lib/supabase-cam-question-id-error";

/** Full mock session: unified conversation + merged audio for one Cam test. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const setId = url.searchParams.get("setId")?.trim() ?? "";
  const testId = url.searchParams.get("testId")?.trim() ?? "";
  if (!setId || !testId) {
    return NextResponse.json({ error: "setId and testId required" }, { status: 400 });
  }

  const meta = getSpeakingCamTest(setId, testId);
  if (!meta) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const content = getSpeakingCamContentOrThrow(setId, testId);
  if (!content) {
    return NextResponse.json({ error: "Test not found" }, { status: 404 });
  }

  const topicName = `${meta.set.examLabel} – ${meta.label}`;

  try {
    const session = await loadCamMockSession(setId, testId, topicName, content);
    return NextResponse.json({ session });
  } catch (err) {
    const migration = camQuestionIdMigrationResponse(err);
    if (migration) return migration;
    throw err;
  }
}
