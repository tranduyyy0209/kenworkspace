import { NextResponse } from "next/server";
import OpenAI from "openai";
import { z } from "zod";
import {
  audioExtensionFromMime,
  buildAudioStoragePath,
  requireServiceStorage,
  uploadSpeakingAudio,
} from "@/lib/ielts-speaking-audio-storage";
import { estimateDurationFromAudioBytes } from "@/lib/ielts-speaking-fluency";
import {
  getPracticeMeta,
  persistPracticeDraftAndShare,
  upsertSpeakingPublicShare,
} from "@/lib/ielts-speaking-public-share";
import { transcribeSpeakingAudio } from "@/lib/ielts-speaking-transcribe";

const metaSchema = z.object({
  questionId: z.string().min(1).max(120),
  questionText: z.string().min(1).max(8000),
  part: z.enum(["1", "2", "3"]),
  topicName: z.string().max(200).optional(),
  /** Full transcript after this clip (client may send accumulated text). */
  transcript: z.string().max(20_000).optional(),
});

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "Missing OPENAI_API_KEY" }, { status: 500 });
  }

  let db;
  try {
    db = requireServiceStorage();
  } catch {
    return NextResponse.json(
      { error: "Audio storage unavailable (missing service role)" },
      { status: 503 },
    );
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

    const openai = new OpenAI({ apiKey });
    const fallbackDuration = estimateDurationFromAudioBytes(buffer.length);
    const { text: clipText, durationSec } = await transcribeSpeakingAudio(
      openai,
      file,
      fallbackDuration,
    );

    const ext = audioExtensionFromMime(file.type || "audio/webm");
    const audioPath = buildAudioStoragePath(questionId, ext);
    await uploadSpeakingAudio(db, audioPath, buffer, file.type || `audio/${ext}`);

    if (!persist) {
      return NextResponse.json({
        text: clipText,
        transcript: clipText,
        audioPath,
        durationSec,
        recordedAt: new Date().toISOString(),
      });
    }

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
    console.error("ielts-speaking/audio error:", err);
    return NextResponse.json(
      { error: "Could not process audio. Try again." },
      { status: 500 },
    );
  }
}
