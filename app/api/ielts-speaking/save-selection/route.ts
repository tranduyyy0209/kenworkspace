import { NextResponse } from "next/server";
import { z } from "zod";
import { requireServiceStorage } from "@/lib/ielts-speaking-audio-storage";
import {
  mergeRecordingClips,
  parseRecordingClips,
  type SpeakingRecordingClip,
} from "@/lib/ielts-speaking-recordings";
import {
  getPracticeMeta,
  persistPracticeDraftAndShare,
  upsertSpeakingPublicShare,
} from "@/lib/ielts-speaking-public-share";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";

const bodySchema = z.object({
  questionId: z.string().min(1).max(120),
  questionText: z.string().min(1).max(8000),
  part: z.enum(["1", "2", "3"]),
  topicName: z.string().max(200).optional(),
  transcript: z.string().max(20_000),
  audioPath: z.string().min(1).max(500),
  durationSec: z.number().optional(),
  clipText: z.string().max(20_000).optional(),
  recordedAt: z.string().optional(),
});

/** Persist learner's chosen recording + transcript for tutor share. */
export async function POST(req: Request) {
  let db;
  try {
    db = requireServiceStorage();
  } catch {
    return NextResponse.json(
      { error: "Storage unavailable (missing service role)" },
      { status: 503 },
    );
  }

  try {
    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const {
      questionId,
      questionText,
      part,
      topicName,
      transcript,
      audioPath,
      durationSec,
      clipText,
      recordedAt,
    } = parsed.data;

    const { meta } = await getPracticeMeta(db, questionId);
    const prevRecordings = parseRecordingClips(meta);

    const clip: SpeakingRecordingClip = {
      id: audioPath,
      audioPath,
      clipText: clipText?.trim() || transcript.trim(),
      durationSec,
      recordedAt: recordedAt ?? new Date().toISOString(),
    };

    const recordings = mergeRecordingClips(prevRecordings, clip);

    const { shareId } = await upsertSpeakingPublicShare(db, {
      questionId,
      questionText,
      part: part as SpeakingPart,
      topicName,
      transcript: transcript.trim(),
      audioPath,
      durationSec,
      existingShareId: meta.shareId,
    });

    await persistPracticeDraftAndShare(db, {
      questionId,
      draft: transcript.trim(),
      shareId,
      lastAudioPath: audioPath,
    });

    const { data: existing } = await db
      .from("ielts_practice")
      .select("history,meta")
      .eq("question_id", questionId)
      .maybeSingle();

    const history = Array.isArray(existing?.history) ? existing.history : [];
    const prevMeta =
      existing?.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
        ? { ...(existing.meta as Record<string, unknown>) }
        : {};

    const nextMeta = {
      ...prevMeta,
      shareId,
      lastAudioPath: audioPath,
      lastTranscript: transcript.trim(),
      selectedRecordingId: audioPath,
      recordings,
    };

    const { error } = await db.from("ielts_practice").upsert(
      {
        question_id: questionId,
        draft: transcript.trim(),
        history,
        meta: nextMeta,
      },
      { onConflict: "question_id" },
    );
    if (error) throw error;

    return NextResponse.json({ ok: true, shareId, recordings });
  } catch (err) {
    console.error("ielts-speaking/save-selection", err);
    return NextResponse.json({ error: "Could not save selection" }, { status: 500 });
  }
}
