import { NextResponse } from "next/server";

/** Lightweight clock for comparing client vs server drift (no auth). */
export function GET() {
  return NextResponse.json(
    { nowMs: Date.now() },
    { headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
