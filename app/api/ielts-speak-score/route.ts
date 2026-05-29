import { NextResponse } from "next/server";

/** Text-only scoring removed — use audio feedback instead. */
export async function POST() {
  return NextResponse.json(
    {
      error:
        "Text-only scoring is disabled. Record your answer and use speaking feedback (audio).",
      code: "use_audio_feedback",
    },
    { status: 410 },
  );
}
