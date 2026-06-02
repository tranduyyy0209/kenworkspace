import { NextRequest, NextResponse } from "next/server";
import {
  isBlackholeFeedRunning,
  turnOffBlackholeLessonAudio,
  turnOnBlackholeLessonAudio,
} from "@/lib/blackhole-feed-server";

export const runtime = "nodejs";

function allowLocalDevOnly(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("127.0.0.1:") || host.startsWith("localhost:");
}

export async function GET(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  return NextResponse.json({ running: isBlackholeFeedRunning() });
}

export async function POST(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  const result = await turnOnBlackholeLessonAudio();
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }
  return NextResponse.json({ running: true, pid: result.pid });
}

export async function DELETE(req: NextRequest) {
  if (!allowLocalDevOnly(req)) {
    return NextResponse.json({ error: "Chỉ dùng trên dev localhost." }, { status: 403 });
  }
  await turnOffBlackholeLessonAudio();
  return NextResponse.json({ running: false });
}
