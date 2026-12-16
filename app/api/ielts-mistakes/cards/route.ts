import { NextResponse } from "next/server";
import { z } from "zod";
import { cardFieldsSchema, db, dbErrorResponse, requireUser, apiError } from "@/lib/ielts-mistakes/db.server";
import {
  IELTS_PARAPHRASE_CARD_SELECT,
  mapIeltsParaphraseCardRow,
  type IeltsParaphraseCardRow,
} from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";

const bodySchema = cardFieldsSchema.extend({ mistakeId: z.string().uuid().nullable().optional() });

/** POST — add a paraphrase card (due now). */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError("card_front_required", 400);
  }
  const { front, back, context, mistakeId } = parsed.data;
  try {
    if (mistakeId) {
      const { data: owner } = await db()
        .from("ielts_mistakes")
        .select("id")
        .eq("id", mistakeId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!owner) return apiError("not_found", 404);
    }
    const { data, error } = await db()
      .from("ielts_paraphrase_cards")
      .insert({
        user_id: user.id,
        mistake_id: mistakeId ?? null,
        front,
        back,
        context: context?.trim() ?? "",
      })
      .select(IELTS_PARAPHRASE_CARD_SELECT)
      .single();
    if (error) throw error;
    return NextResponse.json({ card: mapIeltsParaphraseCardRow(data as IeltsParaphraseCardRow) });
  } catch (e) {
    return dbErrorResponse("cards POST", e);
  }
}
