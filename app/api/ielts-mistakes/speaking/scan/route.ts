import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { loadSpokenAnswers, scanSpokenAnswers } from "@/lib/speaking-mistakes/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const bodySchema = z.object({
  questions: z
    .array(
      z.object({
        questionId: z.string().min(1).max(120),
        questionText: z.string().max(8000),
        part: z.enum(["1", "2", "3"]),
      }),
    )
    .min(1)
    .max(20),
});

/** POST — these answers were just scored: log their mistakes. The same recording is read once. */
export async function POST(req: Request) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const body = bodySchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("invalid", 400);
  if (!process.env.OPENAI_API_KEY) return apiError("openai_not_configured", 503);
  try {
    return NextResponse.json(await scanSpokenAnswers(user.id, await loadSpokenAnswers(body.data.questions)));
  } catch (e) {
    return dbErrorResponse("speaking mistakes scan", e);
  }
}
