import { NextResponse } from "next/server";
import { z } from "zod";
import { judgeDiaryAnswer } from "@/lib/diary-mistakes/server";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";

export const runtime = "nodejs";
export const maxDuration = 30;

const idSchema = z.string().uuid();
const bodySchema = z.object({ answer: z.string().trim().min(1).max(300) });

/** POST {answer} — is this wording right too? Judged by the AI; saves nothing. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = idSchema.safeParse((await params).id);
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!id.success || !body.success) return apiError("invalid", 400);
  if (!process.env.OPENAI_API_KEY) return apiError("openai_not_configured", 503);
  try {
    const verdict = await judgeDiaryAnswer(user.id, id.data, body.data.answer);
    return verdict ? NextResponse.json(verdict) : apiError("not_found", 404);
  } catch (e) {
    return dbErrorResponse("diary check", e);
  }
}
