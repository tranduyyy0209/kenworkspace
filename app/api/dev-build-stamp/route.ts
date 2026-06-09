import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

function allowDevOnly(req: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return false;
  const host = (req.headers.get("host") ?? "").toLowerCase();
  return host.startsWith("127.0.0.1:") || host.startsWith("localhost:");
}

/** Dev-only: confirms which build the running server compiled. */
export async function GET(req: NextRequest) {
  if (!allowDevOnly(req)) {
    return NextResponse.json({ error: "dev only" }, { status: 404 });
  }
  return NextResponse.json({
    stamp: process.env.NEXT_PUBLIC_DEV_BUILD_STAMP ?? null,
    nodeEnv: process.env.NODE_ENV,
    pid: process.pid,
  });
}
