import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  isPreplyLessonVoiceEnabled,
  isPreplyLessonVoicePlaying,
  startPreplyLessonVoiceRoomTest,
  stopPreplyLessonVoicePlayback,
} from "@/lib/preply-lesson-voice-server";
import { turnOffVirtualLessonAudio } from "@/lib/virtual-lesson-audio";

export const runtime = "nodejs";

function allowLocalDevOnly(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("127.0.0.1:") || host.startsWith("localhost:");
}

const bodySchema = z
  .object({
    messages: z
      .array(
        z.object({
          role: z.enum(["teacher", "student"]),
          text: z.string().min(1),
          atSec: z.number().int().nonnegative().optional(),
        }),
      )
      .optional(),
    durationSec: z.number().int().positive().optional(),
    maxSegments: z.number().int().min(2).max(400).optional(),
    quick: z.boolean().optional(),
  })
  .optional();

/**
 * POST — play tutor + student TTS now (BlackHole mic + Mac speakers).
 * Open Preply classroom with mic = BlackHole 2ch before testing.
 */
export async function POST(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json(
      { error: "Chỉ dùng khi chạy npm run dev trên localhost." },
      { status: 403 },
    );
  }

  if (!isPreplyLessonVoiceEnabled()) {
    return NextResponse.json(
      {
        error:
          "Cần OPENAI_API_KEY + virtual mic (Mac BlackHole hoặc Windows VB-Cable). Chạy npm run lesson-audio:setup",
      },
      { status: 503 },
    );
  }

  let body: unknown = undefined;
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (body !== undefined && !parsed.success) {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const result = await startPreplyLessonVoiceRoomTest(parsed.data ?? undefined);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({
    ...result,
    hint:
      "Nghe loa Mac + Preply mic (BlackHole). Dolphin Anty: mic = BlackHole 2ch. Dừng: DELETE /api/preply-lesson-voice/test",
  });
}

export async function DELETE(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  await stopPreplyLessonVoicePlayback();
  await turnOffVirtualLessonAudio();
  return NextResponse.json({
    ok: true,
    voicePlaying: isPreplyLessonVoicePlaying(),
  });
}
