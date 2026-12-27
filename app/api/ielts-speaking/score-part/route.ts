import { NextResponse } from "next/server";
import { z } from "zod";
import { createOpenAI } from "@/lib/openai-client";
import { requireOpenAiUser } from "@/lib/require-openai-user";
import { scoreSpeakingPart } from "@/lib/speaking-part-score.server";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_WAV_BYTES = 4 * 1024 * 1024;

const metaSchema = z.object({
  part: z.enum(["1", "2", "3"]),
  locale: z.enum(["en", "vi"]),
  questions: z
    .array(z.object({ questionId: z.string().min(1).max(120), questionText: z.string().min(1).max(8000) }))
    .min(1)
    .max(20),
});

/** POST form {meta, audio?: WAV} — the bands of one part, judged as a whole. */
export async function POST(req: Request) {
  const user = await requireOpenAiUser(req);
  if (user instanceof NextResponse) return user;
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "openai_not_configured" }, { status: 503 });
  try {
    const form = await req.formData();
    const meta = metaSchema.safeParse(JSON.parse(String(form.get("meta") ?? "null")));
    const audio = form.get("audio");
    if (!meta.success || (audio instanceof File && audio.size > MAX_WAV_BYTES)) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    const wavBase64 =
      audio instanceof File && audio.size > 0 ? Buffer.from(await audio.arrayBuffer()).toString("base64") : null;
    const result = await scoreSpeakingPart(createOpenAI({ apiKey }), { ...meta.data, wavBase64 });
    return result ? NextResponse.json(result) : NextResponse.json({ error: "no_answer" }, { status: 422 });
  } catch (e) {
    console.error("score-part", e);
    return NextResponse.json({ error: "score_failed" }, { status: 500 });
  }
}
