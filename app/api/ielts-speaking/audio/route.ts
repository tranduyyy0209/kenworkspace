import type { SpeechMetrics } from "@/lib/ielts-speaking-fluency";
import { saveSpeechMetrics } from "@/lib/ielts-speaking-speech-store";
import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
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
import {
  assertOpenAiBudget,
  estimateWhisperCostUsd,
  isOpenAiBudgetExceededError,
  OPENAI_WHISPER_MAX_DURATION_SEC,
  openAiBudgetErrorResponse,
  recordWhisperUsage,
} from "@/lib/openai-usage-budget";
import {
  SpeakingNoSpeechError,
  SpeakingNonEnglishError,
  transcribeSpeakingAudio,
} from "@/lib/ielts-speaking-transcribe";

/** Part 2 recordings can be ~120s; allow Whisper + persist headroom. */
export const maxDuration = 120;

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
    const msg = errorMessage(err);
    return NextResponse.json(
      {
        error:
          msg.startsWith("missing_env:")
            ? `Server env missing: ${msg.replace("missing_env:", "")}. Restart dev server after editing .env.`
            : "Could not save audio to storage. Check server logs.",
        code: "storage_config",
      },
      { status: 503 },
    );
  }
  if (err instanceof SpeakingNoSpeechError) {
    return NextResponse.json(
      {
        error:
          "No speech detected (mic silent or recording too short). Check Mac input device and record at least 3 seconds.",
        code: "no_speech",
      },
      { status: 422 },
    );
  }
  if (err instanceof SpeakingNonEnglishError) {
    return NextResponse.json(
      {
        error:
          "Answer must be in English for IELTS Speaking. Record again in English only.",
        code: "non_english",
      },
      { status: 422 },
    );
  }
  // Before the /openai/ check below: its message also names OpenAI, and "record again" cannot help.
  if (isOpenAiBudgetExceededError(err)) {
    return NextResponse.json(openAiBudgetErrorResponse(err), { status: 429 });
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
  /** Fresh exam/practice take — never merge with stored draft. */
  replacePrevious?: boolean;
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
    const clip = input.clipText.trim();
    const accumulated = input.replacePrevious
      ? input.transcriptIn?.trim() || clip
      : input.transcriptIn?.trim() ||
        (prevDraft.trim() && clip
          ? `${prevDraft.trim()} ${clip}`
          : clip || prevDraft);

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

    const replacePrevious =
      form.get("replacePrevious") === "true" ||
      form.get("replacePrevious") === "1";
    const skipTranscribe =
      form.get("skipTranscribe") === "true" || form.get("skipTranscribe") === "1";
    const clipTextRaw = form.get("clipText");
    const clipTextFromForm =
      typeof clipTextRaw === "string" ? clipTextRaw.trim() : "";

    const fallbackDuration = estimateDurationFromAudioBytes(buffer.length);
    let clipText: string;
    let durationSec: number;
    let speech: SpeechMetrics | null = null;

    if (skipTranscribe && clipTextFromForm) {
      clipText = clipTextFromForm;
      durationSec = fallbackDuration;
    } else {
      durationSec = fallbackDuration;
      // Size-based estimate assumes ~32 kbps; higher-bitrate recordings
      // (e.g. built-in mic) overshoot it, so only reject clearly long clips.
      if (durationSec > OPENAI_WHISPER_MAX_DURATION_SEC * 3) {
        return NextResponse.json(
          {
            error: `Recording too long for cloud transcription (max ${OPENAI_WHISPER_MAX_DURATION_SEC}s). Record a shorter answer or edit the transcript.`,
            code: "audio_too_long",
          },
          { status: 400 },
        );
      }
      const transcribed = await (async () => {
        await assertOpenAiBudget(req, estimateWhisperCostUsd(durationSec));
        const whisperFile = whisperFileFromBuffer(buffer, ext, contentType);
        return transcribeSpeakingAudio(createOpenAI({ apiKey }), whisperFile, durationSec);
      })().catch((err: unknown) => {
        // Nothing (in English) was said: there is no answer to keep.
        if (!persist || err instanceof SpeakingNoSpeechError || err instanceof SpeakingNonEnglishError) throw err;
        console.error("ielts-speaking/audio transcription:", err);
        return { failure: err };
      });
      if ("failure" in transcribed) {
        // The recording is kept: scoring hears it again, nothing has to be said twice.
        const kept = await tryPersistRecording({
          questionId,
          questionText,
          part,
          topicName,
          clipText: "",
          audioPath: buildAudioStoragePath(questionId, ext),
          buffer,
          contentType,
          durationSec,
          replacePrevious,
        });
        const failed = audioErrorResponse(transcribed.failure);
        return NextResponse.json(
          { ...((await failed.json()) as object), audioPath: kept.audioPath, shareId: kept.shareId },
          { status: failed.status },
        );
      }
      clipText = transcribed.text;
      durationSec = transcribed.durationSec;
      speech = transcribed.speech;
      void recordWhisperUsage(durationSec);
    }

    const recordedAt = new Date().toISOString();
    const base = {
      text: clipText,
      durationSec,
      recordedAt,
      speech,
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
      replacePrevious,
    });

    if (persisted.audioPath) await saveSpeechMetrics(persisted.audioPath, speech);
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
