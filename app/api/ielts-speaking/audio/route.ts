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
  transcript: z.string().max(20_000).optional(),
});

function errorMessage(err: unknown): string {
  if (err && typeof err === "object" && "message" in err) {
    return String((err as { message: string }).message);
  }
  return String(err ?? "");
}

function audioErrorResponse(err: unknown): NextResponse {
  const msg = errorMessage(err);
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
  if (isTranscriptionError(err) || /openai|api key|rate limit|insufficient_quota/i.test(msg)) {
    return NextResponse.json(
      {
        error: "Could not transcribe audio. Try recording again (speak 3+ seconds).",
        code: "transcription_failed",
      },
      { status: 422 },
    );
  }
  return NextResponse.json(
    { error: "Could not process audio. Try again.", code: "processing_failed", detail: msg.slice(0, 200) },
    { status: 500 },
  );
}

/** Upload + share rows — failures must not discard a good transcript. */
async function tryPersistRecording(input: {
  questionId: string;
  questionText: string;
  part: "1" | "2" | "3";
  topicName?: string;
  transcriptIn?: string;
  clipText: string;
  audioPath: string;
  buffer: Buffer;
  contentType: string;
  durationSec: number;
}): Promise<{
  audioPath?: string;
  shareId?: string;
  transcript: string;
  persistFailed?: boolean;
  persistCode?: string;
}> {
  let db;
  try {
    db = requireServiceStorage();
  } catch {
    return {
      transcript: input.clipText,
      persistFailed: true,
      persistCode: "storage_config",
    };
  }

  try {
    await uploadSpeakingAudio(db, input.audioPath, input.buffer, input.contentType);

    const { draft: prevDraft, meta } = await getPracticeMeta(db, input.questionId);
    const accumulated =
      input.transcriptIn?.trim() ||
      (prevDraft.trim() && input.clipText
        ? `${prevDraft.trim()} ${input.clipText}`
        : input.clipText || prevDraft);

    const { shareId } = await upsertSpeakingPublicShare(db, {
      questionId: input.questionId,
      questionText: input.questionText,
      part: input.part,
      topicName: input.topicName,
      transcript: accumulated,
      audioPath: input.audioPath,
      durationSec: input.durationSec,
      existingShareId: meta.shareId,
    });

    await persistPracticeDraftAndShare(db, {
      questionId: input.questionId,
      draft: accumulated,
      shareId,
      lastAudioPath: input.audioPath,
    });

    return {
      audioPath: input.audioPath,
      shareId,
      transcript: accumulated,
    };
  } catch (err) {
    console.error("ielts-speaking/audio persist:", err);
    return {
      transcript: input.clipText,
      persistFailed: true,
      persistCode: isStorageConfigError(err) ? "storage_config" : "persist_failed",
    };
  }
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
    if (buffer.length < 64) {
      return NextResponse.json(
        { error: "Recording empty. Try again." },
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

    const recordedAt = new Date().toISOString();
    const base = {
      text: clipText,
      durationSec,
      recordedAt,
    };

    if (!persist) {
      return NextResponse.json({
        ...base,
        transcript: clipText,
      });
    }

    const audioPath = buildAudioStoragePath(questionId, ext);
    const persisted = await tryPersistRecording({
      questionId,
      questionText,
      part,
      topicName,
      transcriptIn,
      clipText,
      audioPath,
      buffer,
      contentType,
      durationSec,
    });

    return NextResponse.json({
      ...base,
      transcript: persisted.transcript,
      audioPath: persisted.audioPath,
      shareId: persisted.shareId,
      persistFailed: persisted.persistFailed ?? false,
      code: persisted.persistCode,
    });
  } catch (err) {
    return audioErrorResponse(err);
  }
}
