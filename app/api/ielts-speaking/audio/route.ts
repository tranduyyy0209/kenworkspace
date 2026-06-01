import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import {
  audioExtensionFromMime,
  buildAudioStoragePath,
  isStorageConfigError,
  isTranscriptionError,
  mimeTypeForAudioExt,
  requireServiceStorage,
  uploadSpeakingAudio,
  whisperFileFromBuffer,
} from "@/lib/ielts-speaking-audio-storage";
import { estimateDurationFromAudioBytes } from "@/lib/ielts-speaking-fluency";
import {
  getPracticeMeta,
  persistPracticeDraftAndShare,
  upsertSpeakingPublicShare,
} from "@/lib/ielts-speaking-public-share";
import { transcribeSpeakingAudio } from "@/lib/ielts-speaking-transcribe";

export const maxDuration = 60;

const metaSchema = z.object({
  questionId: z.string().min(1).max(120),
  questionText: z.string().min(1).max(8000),
  part: z.enum(["1", "2", "3"]),
  topicName: z.string().max(200).optional(),
  /** Full transcript after this clip (client may send accumulated text). */
  transcript: z.string().max(20_000).optional(),
});

function audioErrorResponse(err: unknown): NextResponse {
  console.error("ielts-speaking/audio error:", err);
  if (isStorageConfigError(err)) {
    return NextResponse.json(
      {
        error:
          "Audio storage is not set up (Supabase bucket or service role). Ask admin to run scripts/sql/ielts_speaking_audio_bucket.sql.",
        code: "storage_config",
      },
      { status: 503 },
    );
  }
  if (isTranscriptionError(err)) {
    return NextResponse.json(
      {
        error: "Could not transcribe audio. Try recording again (speak 3+ seconds).",
        code: "transcription_failed",
      },
      { status: 422 },
    );
  }
  return NextResponse.json(
    { error: "Could not process audio. Try again.", code: "processing_failed" },
    { status: 500 },
  );
}

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
  }

  try {
    const form = await req.formData();
    const file = form.get("audio");

    const parsed = metaSchema.safeParse({
      questionId: form.get("questionId"),
      questionText: form.get("questionText"),
      part: form.get("part"),
      topicName: form.get("topicName") || undefined,
      transcript: form.get("transcript") || undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Missing questionId, questionText, or part" },
        { status: 400 },
      );
    }

    const { questionId, questionText, part, topicName, transcript: transcriptIn } =
      parsed.data;

    const persistRaw = form.get("persist");
    const persist = persistRaw !== "false" && persistRaw !== "0";

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing audio file" }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length < 500) {
      return NextResponse.json(
        { error: "Recording too short. Speak a bit longer." },
        { status: 400 },
      );
    }

    const nameExt = file.name?.includes(".")
      ? (file.name.split(".").pop() ?? "")
      : "";
    const ext =
      nameExt && nameExt.length <= 5
        ? nameExt
        : audioExtensionFromMime(file.type || "audio/webm");
    const contentType =
      file.type?.split(";")[0]?.trim() || mimeTypeForAudioExt(ext);

    const openai = new OpenAI({ apiKey });
    const fallbackDuration = estimateDurationFromAudioBytes(buffer.length);
    const whisperFile = whisperFileFromBuffer(buffer, ext, contentType);
    const { text: clipText, durationSec } = await transcribeSpeakingAudio(
      openai,
      whisperFile,
      fallbackDuration,
    );

    // Practice mode: skip storage entirely — client uses blob URL for local playback.
    if (!persist) {
      return NextResponse.json({
        text: clipText,
        transcript: clipText,
        durationSec,
        recordedAt: new Date().toISOString(),
      });
    }

    // Persist mode: require Supabase storage.
    let db;
    try {
      db = requireServiceStorage();
    } catch {
      return NextResponse.json(
        {
          error:
            "Audio storage is not set up (Supabase bucket or service role). Ask admin to run scripts/sql/ielts_speaking_audio_bucket.sql.",
          code: "storage_config",
        },
        { status: 503 },
      );
    }

    const audioPath = buildAudioStoragePath(questionId, ext);
    await uploadSpeakingAudio(db, audioPath, buffer, contentType);

    const { draft: prevDraft, meta } = await getPracticeMeta(db, questionId);
    const accumulated =
      transcriptIn?.trim() ||
      (prevDraft.trim() && clipText
        ? `${prevDraft.trim()} ${clipText}`
        : clipText || prevDraft);

    const { shareId } = await upsertSpeakingPublicShare(db, {
      questionId,
      questionText,
      part,
      topicName,
      transcript: accumulated,
      audioPath,
      durationSec,
      existingShareId: meta.shareId,
    });

    await persistPracticeDraftAndShare(db, {
      questionId,
      draft: accumulated,
      shareId,
      lastAudioPath: audioPath,
    });

    return NextResponse.json({
      text: clipText,
      transcript: accumulated,
      audioPath,
      durationSec,
      shareId,
      recordedAt: new Date().toISOString(),
    });
  } catch (err) {
    return audioErrorResponse(err);
  }
}
