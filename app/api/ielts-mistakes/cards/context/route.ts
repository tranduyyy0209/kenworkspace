import { NextResponse } from "next/server";
import { z } from "zod";
import { db, dbErrorResponse, requireUser, apiError } from "@/lib/ielts-mistakes/db.server";
import { loadCardContexts } from "@/lib/ielts-mistakes/card-context.server";

export const runtime = "nodejs";

const MAX_IDS = 40;

/** GET ?ids=<card id>,<card id>: the test question behind each card (see loadCardContexts). */
export async function GET(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;

  const ids = (new URL(req.url).searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => z.string().uuid().safeParse(s).success)
    .slice(0, MAX_IDS);
  if (ids.length === 0) return apiError("invalid", 400);

  try {
    const { data: cards, error } = await db()
      .from("ielts_paraphrase_cards")
      .select("id,mistake_id,front")
      .eq("user_id", user.id)
      .in("id", ids);
    if (error) throw error;
    const contexts = await loadCardContexts(
      user.id,
      (cards ?? []) as { id: string; mistake_id: string | null; front: string }[],
      // ?audio=1: also the Listening sentence's audio clip (the paraphrase quiz).
      { audio: new URL(req.url).searchParams.get("audio") === "1" },
    );
    return NextResponse.json({ contexts });
  } catch (e) {
    return dbErrorResponse("cards context", e);
  }
}
