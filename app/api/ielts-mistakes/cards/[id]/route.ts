import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiError,
  cardSelect,
  cardsHaveRefineColumns,
  db,
  dbErrorResponse,
  requireUser,
} from "@/lib/ielts-mistakes/db.server";
import { nextCardState } from "@/lib/ielts-mistakes/schedule";
import {
  mapIeltsParaphraseCardRow,
  type IeltsParaphraseCardRow,
} from "@/lib/ielts-mistakes/types";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.union([
  z.object({ review: z.enum(["remember", "forget"]) }),
  z.object({
    front: z.string().trim().min(1).max(300).optional(),
    back: z.string().trim().max(300).optional(),
    context: z.string().trim().max(300).optional(),
    meaning: z.string().trim().max(300).optional(),
  }),
]);

/** PATCH — {review: "remember"|"forget"} moves the card on its schedule; otherwise edits text. */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError("not_found", 404);
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return apiError("invalid", 400);
  }

  try {
    let update: Record<string, unknown>;
    if ("review" in parsed.data) {
      const { data: current, error: readErr } = await db()
        .from("ielts_paraphrase_cards")
        .select("box,reviews,lapses")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle();
      if (readErr) throw readErr;
      if (!current) return apiError("not_found", 404);
      const remembered = parsed.data.review === "remember";
      const next = nextCardState(current.box ?? 0, remembered);
      update = {
        box: next.box,
        due_at: next.dueAt,
        reviews: (current.reviews ?? 0) + 1,
        lapses: (current.lapses ?? 0) + (remembered ? 0 : 1),
        last_reviewed_at: new Date().toISOString(),
      };
    } else {
      update = {};
      if (parsed.data.front !== undefined) update.front = parsed.data.front;
      if (parsed.data.back !== undefined) update.back = parsed.data.back;
      if (parsed.data.context !== undefined) update.context = parsed.data.context;
      if (parsed.data.meaning !== undefined && (await cardsHaveRefineColumns())) {
        update.meaning = parsed.data.meaning;
      }
      if (Object.keys(update).length === 0) {
        return apiError("nothing_to_save", 400);
      }
    }

    const { data, error } = await db()
      .from("ielts_paraphrase_cards")
      .update(update)
      .eq("id", id)
      .eq("user_id", user.id)
      .select(await cardSelect())
      .maybeSingle();
    if (error) throw error;
    if (!data) return apiError("not_found", 404);
    return NextResponse.json({ card: mapIeltsParaphraseCardRow(data as unknown as IeltsParaphraseCardRow) });
  } catch (e) {
    return dbErrorResponse("cards PATCH", e);
  }
}

export async function DELETE(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError("not_found", 404);
  }
  try {
    const { error } = await db()
      .from("ielts_paraphrase_cards")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return dbErrorResponse("cards DELETE", e);
  }
}
