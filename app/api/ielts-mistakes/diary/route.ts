import { NextResponse } from "next/server";
import { hasPendingDiaryScan, listDiaryMistakes } from "@/lib/diary-mistakes/server";
import { dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";

export const runtime = "nodejs";

/** GET — the diary mistakes, and whether a diary entry is still waiting to be read. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    const [items, scanPending] = await Promise.all([listDiaryMistakes(user.id), hasPendingDiaryScan(user.id)]);
    return NextResponse.json({ items, scanPending });
  } catch (e) {
    return dbErrorResponse("diary list", e);
  }
}
