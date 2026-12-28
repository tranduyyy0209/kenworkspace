import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { dismissSpeakingMistake, recordSpeakingMistake } from "@/lib/speaking-mistakes/server";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const idSchema = z.string().uuid();

/** PATCH {correct?: true} — "I said it right" (it was misheard); without it "I don't know": wrong, back tomorrow. */
export async function PATCH(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return apiError("invalid", 400);
  try {
    const body = (await req.json().catch(() => null)) as { correct?: unknown } | null;
    const item = await recordSpeakingMistake(user.id, id.data, body?.correct === true);
    return item ? NextResponse.json({ item }) : apiError("not_found", 404);
  } catch (e) {
    return dbErrorResponse("speaking mistake give up", e);
  }
}

/** DELETE — off the list, and never added again. */
export async function DELETE(req: Request, { params }: Ctx) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = idSchema.safeParse((await params).id);
  if (!id.success) return apiError("invalid", 400);
  try {
    return (await dismissSpeakingMistake(user.id, id.data))
      ? NextResponse.json({ ok: true })
      : apiError("not_found", 404);
  } catch (e) {
    return dbErrorResponse("speaking mistake dismiss", e);
  }
}
