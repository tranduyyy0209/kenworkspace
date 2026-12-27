import { NextResponse } from "next/server";
import { dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { listSpeakingMistakes } from "@/lib/speaking-mistakes/server";

export const runtime = "nodejs";

/** GET — the Speaking mistakes to say again. */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  try {
    return NextResponse.json({ items: await listSpeakingMistakes(user.id) });
  } catch (e) {
    return dbErrorResponse("speaking mistakes list", e);
  }
}
