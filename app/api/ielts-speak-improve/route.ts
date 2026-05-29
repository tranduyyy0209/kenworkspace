import { NextResponse } from "next/server";

/** Full-paragraph rewrite removed — use structured audio feedback instead. */
export async function POST() {
  return NextResponse.json(
    {
      error:
        "Full answer rewrite is disabled. Use speaking feedback (spot fixes + bands from audio).",
      code: "use_audio_feedback",
    },
    { status: 410 },
  );
}
