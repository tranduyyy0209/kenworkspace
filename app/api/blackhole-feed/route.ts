import { NextRequest, NextResponse } from "next/server";
import {
  isBlackholeFeedRunning,
  startPinkNoiseFeed,
  turnOffBlackholeLessonAudio,
} from "@/lib/blackhole-feed-server";
import {
  allowLocalMacAudioApi,
  LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
} from "@/lib/local-mac-audio-access";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json({
      running: false,
      devOnly: true,
      reason: LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
    });
  }
  return NextResponse.json({ running: isBlackholeFeedRunning() });
}

export async function POST(req: NextRequest) {
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json(
      { error: LOCAL_MAC_AUDIO_DEV_ONLY_REASON },
      { status: 403 },
    );
  }
  const result = await startPinkNoiseFeed();
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({
    running: true,
    pid: result.pid,
    device: result.device,
    mode: "pink",
  });
}

export async function DELETE(req: NextRequest) {
  if (!allowLocalMacAudioApi(req)) {
    return NextResponse.json({
      running: false,
      devOnly: true,
      reason: LOCAL_MAC_AUDIO_DEV_ONLY_REASON,
    });
  }
  await turnOffBlackholeLessonAudio();
  return NextResponse.json({ running: false });
}
