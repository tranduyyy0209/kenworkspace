import { NextResponse } from "next/server";
import OpenAI from "openai";
import type { ChatCompletionContentPart } from "openai/resources/chat/completions";
import {
  downloadSpeakingAudio,
  openAiAudioFormat,
  requireServiceStorage,
} from "@/lib/ielts-speaking-audio-storage";
import { computeSpeakingFluency } from "@/lib/ielts-speaking-fluency";
import {
  buildSpeakingFeedbackRescorePrompt,
  buildSpeakingFeedbackSystemPrompt,
  buildSpeakingFeedbackUserText,
  minWordsForSpeakingFeedback,
  parseSpeakingFeedbackJson,
  speakingBandsLookUniformlyScored,
  speakingFeedbackRequestSchema,
  type SpeakingFeedbackResult,
} from "@/lib/ielts-speaking-feedback";
import {
  getPracticeMeta,
  persistPracticeDraftAndShare,
  upsertSpeakingPublicShare,
} from "@/lib/ielts-speaking-public-share";
import { supabaseForUserData } from "@/lib/supabase-server";
import { transcribeSpeakingAudio } from "@/lib/ielts-speaking-transcribe";

function feedbackModel(): string {
  return (
    process.env.OPENAI_SPEAKING_FEEDBACK_MODEL?.trim() ||
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim() ||
    process.env.OPENAI_MODEL?.trim() ||
    "gpt-4o"
  );
}

async function requestSpeakingFeedback(
  openai: OpenAI,
  part: "1" | "2" | "3",
  locale: "en" | "vi",
  userParts: ChatCompletionContentPart[],
  extraSystem?: string,
): Promise<SpeakingFeedbackResult> {
  const system = extraSystem
    ? `${buildSpeakingFeedbackSystemPrompt(part, locale)}\n\n${extraSystem}`
    : buildSpeakingFeedbackSystemPrompt(part, locale);

  const response = await openai.chat.completions.create({
    model: feedbackModel(),
    temperature: 0.35,
    messages: [
      { role: "system", content: system },
      { role: "user", content: userParts },
    ],
    response_format: { type: "json_object" },
    max_tokens: 4096,
  });

  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) throw new Error("empty_response");
  return parseSpeakingFeedbackJson(raw);
}

export async function POST(req: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Speaking feedback unavailable (missing API key)" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = speakingFeedbackRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const {
    audioPath,
    questionId,
    question,
    part,
    topicName,
    transcript: transcriptIn,
    locale = "en",
  } = parsed.data;

  let storage;
  try {
    storage = requireServiceStorage();
  } catch {
    return NextResponse.json(
      { error: "Audio storage unavailable" },
      { status: 503 },
    );
  }

  try {
    const buffer = await downloadSpeakingAudio(storage, audioPath);
    const ext = audioPath.split(".").pop() ?? "webm";
    const format = openAiAudioFormat(ext);
    const base64 = buffer.toString("base64");

    const openai = new OpenAI({ apiKey });
    const audioFile = new File([new Uint8Array(buffer)], `answer.${ext}`, {
      type: `audio/${ext}`,
    });

    let transcript = transcriptIn?.trim() ?? "";
    let durationSec = 30;
    if (!transcript) {
      const tr = await transcribeSpeakingAudio(openai, audioFile, 30);
      transcript = tr.text;
      durationSec = tr.durationSec;
    }

    const words = transcript.split(/\s+/).filter(Boolean).length;
    const minWords = minWordsForSpeakingFeedback(part);
    if (words < minWords) {
      return NextResponse.json(
        {
          error: `Answer too short (${words} words). Speak at least ~${minWords} words for feedback.`,
          wordCount: words,
          minWords,
        },
        { status: 400 },
      );
    }

    const fluency = computeSpeakingFluency(transcript, durationSec);
    const userText = buildSpeakingFeedbackUserText(
      part,
      question,
      transcript,
      fluency,
    );

    const userParts: ChatCompletionContentPart[] = [
      { type: "text", text: userText },
      {
        type: "input_audio",
        input_audio: { data: base64, format },
      },
    ];

    let feedback = await requestSpeakingFeedback(
      openai,
      part,
      locale,
      userParts,
    );

    if (speakingBandsLookUniformlyScored(feedback.criteria)) {
      try {
        const rescored = await requestSpeakingFeedback(
          openai,
          part,
          locale,
          userParts,
          buildSpeakingFeedbackRescorePrompt(locale),
        );
        feedback = rescored;
      } catch {
        /* keep first pass */
      }
    }

    const db = supabaseForUserData();
    const { meta } = await getPracticeMeta(db, questionId);
    const { shareId } = await upsertSpeakingPublicShare(db, {
      questionId,
      questionText: question,
      part,
      topicName,
      transcript,
      audioPath,
      durationSec: fluency.durationSec,
      feedback,
      fluency,
      existingShareId: meta.shareId,
    });
    await persistPracticeDraftAndShare(db, {
      questionId,
      draft: transcript,
      shareId,
      lastAudioPath: audioPath,
    });

    const uniformBands = speakingBandsLookUniformlyScored(feedback.criteria);

    return NextResponse.json({
      feedback,
      transcript,
      fluency,
      shareId,
      audioPath,
      uniformBands,
    });
  } catch (err) {
    console.error("ielts-speak-feedback error:", err);
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("download") || msg.includes("storage")) {
      return NextResponse.json(
        { error: "Could not load recording. Record again." },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { error: "Could not generate speaking feedback. Try again." },
      { status: 500 },
    );
  }
}
