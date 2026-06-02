import { NextRequest, NextResponse } from "next/server";
import {
  isBlackholeFeedRunning,
  isBlackholeLessonAudioEnabled,
  turnOffBlackholeLessonAudio,
  turnOnBlackholeLessonAudio,
} from "@/lib/blackhole-feed-server";

export const runtime = "nodejs";

function allowLocalDevOnly(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("127.0.0.1:") || host.startsWith("localhost:");
}

/** POST = turnon, DELETE = turnoff (macOS + localhost dev only; no .env required). */
export async function POST(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json(
      { error: "Chỉ dùng khi chạy npm run dev trên localhost." },
      { status: 403 },
    );
  }

  if (!isBlackholeLessonAudioEnabled()) {
    return NextResponse.json(
      { skipped: true, reason: "not macOS or BLACKHOLE_LESSON_AUDIO=off" },
      { status: 200 },
    );
  }

  const result = await turnOnBlackholeLessonAudio();
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({ ok: true, mode: "integrated", pid: result.pid });
}

export async function DELETE(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json(
      { error: "Chỉ dùng khi chạy npm run dev trên localhost." },
      { status: 403 },
    );
  }

  await turnOffBlackholeLessonAudio();
  return NextResponse.json({
    ok: true,
    mode: "integrated",
    running: isBlackholeFeedRunning(),
  });
}

export async function GET(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  return NextResponse.json({
    enabled: isBlackholeLessonAudioEnabled(),
    running: isBlackholeFeedRunning(),
  });
}
