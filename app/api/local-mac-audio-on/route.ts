import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getVirtualAudioStatus,
  isVirtualFeedRunning,
  isVirtualLessonAudioEnabled,
  turnOffVirtualLessonAudio,
} from "@/lib/virtual-lesson-audio";
import {
  isPreplyLessonVoiceEnabled,
  claimVoiceArmEpoch,
  isPreplyLessonVoicePlaying,
  isPreplyLessonVoicePreparing,
  startPreplyLessonVoicePlayback,
  stopPreplyLessonVoicePlayback,
} from "@/lib/preply-lesson-voice-server";

export const runtime = "nodejs";

function allowLocalDevOnly(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("127.0.0.1:") || host.startsWith("localhost:");
}

const voiceBodySchema = z.object({
  voice: z.object({
    messages: z.array(
      z.object({
        role: z.enum(["teacher", "student"]),
        text: z.string().min(1),
        atSec: z.number().int().nonnegative().optional(),
      }),
    ),
    durationSec: z.number().int().positive(),
    lessonStartMs: z.number().int().positive().optional(),
    tutorGender: z.enum(["male", "female"]).optional(),
  }),
});

/** POST = arm TTS dialogue → BlackHole (ffmpeg). DELETE = stop. */
export async function POST(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json(
      { error: "Chỉ dùng khi chạy npm run dev trên localhost." },
      { status: 403 },
    );
  }

  if (!isVirtualLessonAudioEnabled()) {
    const status = await getVirtualAudioStatus(isPreplyLessonVoiceEnabled());
    return NextResponse.json(
      {
        skipped: true,
        reason: status.reason ?? "virtual lesson audio unavailable",
        platform: status.platform,
        setupCommand: status.setupCommand,
        dolphinMicHint: status.dolphinMicHint,
      },
      { status: 200 },
    );
  }

  let body: unknown = null;
  try {
    const raw = await req.text();
    if (raw.trim()) body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = voiceBodySchema.safeParse(body);
  if (parsed.success && isPreplyLessonVoiceEnabled()) {
    const { messages, durationSec, lessonStartMs, tutorGender } =
      parsed.data.voice;
    const armEpoch = claimVoiceArmEpoch();
    const result = await startPreplyLessonVoicePlayback({
      messages,
      durationSec,
      lessonStartMs: lessonStartMs ?? Date.now(),
      tutorGender,
      armEpoch,
    });
    if (!result.ok && result.error === "Voice cancelled") {
      return NextResponse.json({ ok: true, cancelled: true }, { status: 200 });
    }
    if (result.ok) {
      return NextResponse.json({
        ok: true,
        mode: result.mode,
        sessionId: result.sessionId,
        segmentCount: result.segmentCount,
        tutorGender: result.tutorGender,
        studentVoice: result.studentVoice,
      });
    }
    console.warn("[local-mac-audio-on] voice failed:", result.error);
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json(
    {
      error:
        "Cần JSON voice (TTS hội thoại).",
    },
    { status: 400 },
  );
}

export async function DELETE(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json(
      { error: "Chỉ dùng khi chạy npm run dev trên localhost." },
      { status: 403 },
    );
  }

  await stopPreplyLessonVoicePlayback();
  await turnOffVirtualLessonAudio();
  return NextResponse.json({
    ok: true,
    running: isVirtualFeedRunning(),
    voicePlaying: isPreplyLessonVoicePlaying(),
  });
}

export async function GET(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  const voiceEnabled = isPreplyLessonVoiceEnabled();
  const status = await getVirtualAudioStatus(voiceEnabled);
  return NextResponse.json({
    ...status,
    enabled: status.enabled,
    voiceEnabled,
    running: isVirtualFeedRunning(),
    voicePlaying: isPreplyLessonVoicePlaying(),
    voicePreparing: isPreplyLessonVoicePreparing(),
    oneClickReady: status.ready && voiceEnabled,
  });
}
