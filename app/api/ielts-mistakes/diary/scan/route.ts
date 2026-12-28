import { NextResponse } from "next/server";
import { scanNextDiaryEntry } from "@/lib/diary-mistakes/server";
import { dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";

export const runtime = "nodejs";
export const maxDuration = 30;

/** POST — reads one finished diary entry or chat that has not been read yet (none: does nothing). */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    return NextResponse.json(await scanNextDiaryEntry(user.id));
  } catch (e) {
    return dbErrorResponse("diary scan", e);
  }
}
