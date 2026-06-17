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
  getPreplyLessonVoiceRuntimeStatus,
  startPreplyLessonVoicePlayback,
  stopPreplyLessonVoicePlayback,
} from "@/lib/preply-lesson-voice-server";
import {
  allowLocalMacAudioApi,
  LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
} from "@/lib/local-mac-audio-access";

export const runtime = "nodejs";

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
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json(
      { error: LOCAL_MAC_AUDIO_DEV_ONLY_REASON },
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
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error, voiceError: result.error },
        { status: 503 },
      );
    }
    return NextResponse.json({
      ok: true,
      mode: "voice",
      preparing: false,
      sessionId: result.sessionId,
      segmentCount: result.segmentCount,
      segmentsPumped: result.segmentsPumped,
      blackholeDevice: result.blackholeDevice,
      speakerMirror: result.speakerMirror,
      tutorGender: result.tutorGender,
      studentVoice: result.studentVoice,
    });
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
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json({
      ok: true,
      running: false,
      devOnly: true,
      reason: LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
    });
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
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json({
      enabled: false,
      voiceEnabled: false,
      running: false,
      devOnly: true,
      reason: LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
    });
  }
  const voiceEnabled = isPreplyLessonVoiceEnabled();
  const status = await getVirtualAudioStatus(voiceEnabled);
  const runtime = getPreplyLessonVoiceRuntimeStatus();
  return NextResponse.json({
    ...status,
    enabled: status.enabled,
    voiceEnabled,
    running: isVirtualFeedRunning(),
    voicePlaying: isPreplyLessonVoicePlaying(),
    voicePreparing: isPreplyLessonVoicePreparing(),
    oneClickReady: status.ready && voiceEnabled,
    segmentsPumped: runtime.segmentsPumped,
    lastPumpError: runtime.lastPumpError,
    pumpFailStreak: runtime.pumpFailStreak,
  });
}
