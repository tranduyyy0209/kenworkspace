import { NextResponse } from "next/server";
import {
  requireServiceStorage,
  signedSpeakingAudioUrl,
} from "@/lib/ielts-speaking-audio-storage";

/** Signed URL for previewing a stored speaking clip (practice UI). */
export async function GET(req: Request) {
  const path = new URL(req.url).searchParams.get("path")?.trim();
  if (!path || path.includes("..")) {
    return NextResponse.json({ error: "Missing path" }, { status: 400 });
  }

  let db;
  try {
    db = requireServiceStorage();
  } catch {
    return NextResponse.json({ error: "Storage unavailable" }, { status: 503 });
  }

  const url = await signedSpeakingAudioUrl(db, path);
  if (!url) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({ url });
}
