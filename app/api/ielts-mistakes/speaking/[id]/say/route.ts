import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError, dbErrorResponse, requireUser } from "@/lib/ielts-mistakes/db.server";
import { SpeakingNoSpeechError, SpeakingNonEnglishError } from "@/lib/ielts-speaking-transcribe";
import { checkSpokenFix } from "@/lib/speaking-mistakes/server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 4 * 1024 * 1024;

/** POST form {audio, count: "1" | "0"} — hears the sentence said again and checks the fix. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser(req);
  if (user instanceof NextResponse) return user;
  const id = z.string().uuid().safeParse((await params).id);
  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!id.success || !(audio instanceof File) || audio.size === 0 || audio.size > MAX_BYTES) {
    return apiError("invalid", 400);
  }
  if (!process.env.OPENAI_API_KEY) return apiError("openai_not_configured", 503);
  try {
    const result = await checkSpokenFix(user.id, id.data, audio, form?.get("count") === "1");
    return result ? NextResponse.json(result) : apiError("not_found", 404);
  } catch (e) {
    if (e instanceof SpeakingNoSpeechError || e instanceof SpeakingNonEnglishError) {
      return apiError("no_speech", 422);
    }
    return dbErrorResponse("speaking mistake say", e);
  }
}
