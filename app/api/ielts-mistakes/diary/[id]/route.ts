import { NextResponse } from "next/server";
import { z } from "zod";
import { dismissDiaryMistake, recordDiaryMistake } from "@/lib/diary-mistakes/server";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();
const bodySchema = z.object({ correct: z.boolean(), answer: z.string().max(300).optional() });

/** PATCH {correct, answer?} — records one answer (spaced review). */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = idSchema.safeParse((await params).id);
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) return apiError("invalid", 400);
  try {
    const item = await recordDiaryMistake(user.id, id.data, body.data.correct, body.data.answer);
    return item ? NextResponse.json({ item }) : apiError("not_found", 404);
  } catch (e) {
    return dbErrorResponse("diary review", e);
  }
}

/** DELETE — "not a mistake": off the list, and never added again. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return apiError("invalid", 400);
  try {
    return (await dismissDiaryMistake(user.id, id.data))
      ? NextResponse.json({ ok: true })
      : apiError("not_found", 404);
  } catch (e) {
    return dbErrorResponse("diary dismiss", e);
  }
}
