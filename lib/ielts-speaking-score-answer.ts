import type { ChatCompletionContentPart } from "openai/resources/chat/completions";
import OpenAI from "openai";
import {
  downloadSpeakingAudio,
  openAiAudioFormat,
  requireServiceStorage,
} from "@/lib/ielts-speaking-audio-storage";
import { computeSpeakingFluency } from "@/lib/ielts-speaking-fluency";
import {
  buildSpeakingFeedbackSystemPrompt,
  computeSpeakingOverallBand,
  buildSpeakingFeedbackUserText,
  parseSpeakingFeedbackJson,
  speakingBandsLookUniformlyScored,
  type SpeakingFeedbackResult,
  type SpeakingPart,
} from "@/lib/ielts-speaking-feedback";
import {
  getPracticeMeta,
  persistPracticeDraftAndShare,
  upsertSpeakingPublicShare,
} from "@/lib/ielts-speaking-public-share";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";
import { supabaseForUserData } from "@/lib/supabase-server";
import { transcribeSpeakingAudio } from "@/lib/ielts-speaking-transcribe";

function isAudioOnlyModel(model: string): boolean {
  return /audio|realtime/i.test(model);
}

function feedbackAudioModel(): string | null {
  const m = process.env.OPENAI_SPEAKING_FEEDBACK_MODEL?.trim();
  if (m && feedbackModelSupportsInputAudio(m)) return m;
  return null;
}

function feedbackModel(): string {
  return feedbackTextFallbackModel();
}

/** Chat Completions only accept input_audio on audio-capable models (e.g. gpt-4o-audio-preview). */
function feedbackModelSupportsInputAudio(model: string): boolean {
  const m = model.toLowerCase();
  return m.includes("audio") || m.includes("realtime");
}

function feedbackTextFallbackModel(): string {
  const candidates = [
    process.env.OPENAI_WRITING_FEEDBACK_MODEL?.trim(),
    process.env.OPENAI_MODEL?.trim(),
    "gpt-4o",
  ];
  for (const m of candidates) {
    if (m && !isAudioOnlyModel(m)) return m;
  }
  return "gpt-4o";
}

function isFeedbackModelOrAudioError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: number; code?: string; message?: string };
  if (e.code === "model_not_found" || e.code === "invalid_value") return true;
  const msg = String(e.message ?? "").toLowerCase();
  return (
    e.status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("do not have access") ||
    msg.includes("input_audio") ||
    msg.includes("image_url type")
  );
}

async function requestSpeakingFeedback(
  openai: OpenAI,
  part: SpeakingPart,
  locale: "en" | "vi",
  userParts: ChatCompletionContentPart[],
  extraSystem?: string,
  model = feedbackModel(),
  textOnlyScoring = false,
): Promise<SpeakingFeedbackResult> {
  const baseSystem = buildSpeakingFeedbackSystemPrompt(part, locale, textOnlyScoring);
  const system = extraSystem ? `${baseSystem}\n\n${extraSystem}` : baseSystem;

  const response = await openai.chat.completions.create({
    model,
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

async function requestSpeakingFeedbackSafe(
  openai: OpenAI,
  part: SpeakingPart,
  locale: "en" | "vi",
  userParts: ChatCompletionContentPart[],
  textOnlyUserText: string,
  extraSystem?: string,
): Promise<SpeakingFeedbackResult> {
  const hasAudioPart = userParts.some((p) => p.type === "input_audio");
  const audioModel = hasAudioPart ? feedbackAudioModel() : null;
  const model = audioModel ?? feedbackTextFallbackModel();
  const parts =
    audioModel != null ? userParts : [{ type: "text" as const, text: textOnlyUserText }];
  const textOnly = audioModel == null;

  try {
    return await requestSpeakingFeedback(
      openai,
      part,
      locale,
      parts,
      extraSystem,
      model,
      textOnly,
    );
  } catch (err) {
    if (model === feedbackTextFallbackModel() || !isFeedbackModelOrAudioError(err)) {
      throw err;
    }
    console.warn(
      "speaking feedback: audio model unavailable, using text-only",
      audioModel,
      err instanceof Error ? err.message : err,
    );
    return await requestSpeakingFeedback(
      openai,
      part,
      locale,
      [{ type: "text", text: textOnlyUserText }],
      extraSystem,
      feedbackTextFallbackModel(),
      true,
    );
  }
}

const SPEAKING_CRITERIA = [
  "fluency_coherence",
  "lexical_resource",
  "grammatical_range",
  "pronunciation",
] as const;

/** Re-judge only the four bands when the first pass gave them all the same value. */
async function rescoreSpeakingBandsOnly(
  openai: OpenAI,
  feedback: SpeakingFeedbackResult,
  answerText: string,
): Promise<SpeakingFeedbackResult> {
  const summaries = SPEAKING_CRITERIA.map(
    (k) => `${k}: band ${feedback.criteria[k].band} — ${feedback.criteria[k].summary}`,
  ).join("\n");
  const response = await openai.chat.completions.create({
    model: feedbackTextFallbackModel(),
    temperature: 0.2,
    max_tokens: 120,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "You are an IELTS Speaking examiner. A first pass gave all four criteria the same band, which is rarely accurate. Using the answer and the examiner notes, re-judge each criterion independently (whole bands 0-9; keep a band if it is truly justified). Return ONLY JSON: {\"fluency_coherence\": n, \"lexical_resource\": n, \"grammatical_range\": n, \"pronunciation\": n}",
      },
      { role: "user", content: `${answerText}\n\nFirst-pass notes:\n${summaries}` },
    ],
  });
  const raw = response.choices[0]?.message?.content?.trim();
  if (!raw) return feedback;
  const bands = JSON.parse(raw) as Record<string, unknown>;
  const criteria = { ...feedback.criteria };
  for (const k of SPEAKING_CRITERIA) {
    const n = Number(bands[k]);
    if (Number.isFinite(n)) {
      criteria[k] = { ...criteria[k], band: Math.min(9, Math.max(0, Math.round(n))) };
    }
  }
  return { ...feedback, criteria, overall_band: computeSpeakingOverallBand(criteria) };
}

export type ScoreSpeakingAnswerInput = {
  questionId: string;
  question: string;
  part: SpeakingPart;
  topicName?: string;
  transcript?: string;
  audioPath?: string;
  locale?: "en" | "vi";
  durationSec?: number;
  /** Save share + history row (default true). */
  persist?: boolean;
  /** Appended to the speaking coach system prompt (e.g. diary writing mode). */
  extraSystemPrompt?: string;
  /** Label user answer as written diary text in the scoring prompt. */
  writtenDiary?: boolean;
};

export type ScoreSpeakingAnswerResult = {
  feedback: SpeakingFeedbackResult;
  transcript: string;
  fluency: SpeakingFluencyMetrics;
  shareId?: string;
  audioPath?: string;
};

export async function scoreSpeakingAnswer(
  openai: OpenAI,
  input: ScoreSpeakingAnswerInput,
): Promise<ScoreSpeakingAnswerResult> {
  const locale = input.locale ?? "en";
  const extraSystem = input.extraSystemPrompt?.trim() || undefined;
  const writtenDiary = input.writtenDiary === true;
  let transcript = input.transcript?.trim() ?? "";
  let durationSec =
    typeof input.durationSec === "number" && input.durationSec > 0
      ? input.durationSec
      : 30;
  let resolvedAudioPath = input.audioPath?.trim() ?? "";
  let userParts: ChatCompletionContentPart[];

  if (resolvedAudioPath) {
    const storage = requireServiceStorage();
    const ext = resolvedAudioPath.split(".").pop() ?? "webm";
    let buffer: Buffer | null = null;

    if (!transcript) {
      buffer = await downloadSpeakingAudio(storage, resolvedAudioPath);
      const audioFile = new File([new Uint8Array(buffer)], `answer.${ext}`, {
        type: `audio/${ext}`,
      });
      const tr = await transcribeSpeakingAudio(openai, audioFile, 30);
      transcript = tr.text;
      durationSec = tr.durationSec;
    }

    const fluencyForAudio = computeSpeakingFluency(transcript, durationSec);
    const userText = buildSpeakingFeedbackUserText(
      input.part,
      input.question,
      transcript,
      fluencyForAudio,
      { writtenDiary },
    );

    const audioModel = feedbackAudioModel();
    if (audioModel) {
      if (!buffer) {
        buffer = await downloadSpeakingAudio(storage, resolvedAudioPath);
      }
      const format = openAiAudioFormat(ext);
      const base64 = buffer.toString("base64");
      userParts = [
        { type: "text", text: userText },
        {
          type: "input_audio",
          input_audio: { data: base64, format },
        },
      ];
    } else {
      userParts = [{ type: "text", text: userText }];
    }
  } else {
    if (!transcript) {
      throw new Error("transcript_required");
    }
    const fluencyForText = computeSpeakingFluency(transcript, durationSec);
    const userText = buildSpeakingFeedbackUserText(
      input.part,
      input.question,
      transcript,
      fluencyForText,
      { writtenDiary },
    );
    userParts = [{ type: "text", text: userText }];
    resolvedAudioPath = "";
  }

  const fluency = computeSpeakingFluency(transcript, durationSec);
  const textOnlyUserText = buildSpeakingFeedbackUserText(
    input.part,
    input.question,
    transcript,
    fluency,
    { writtenDiary },
  );

  let feedback = await requestSpeakingFeedbackSafe(
    openai,
    input.part,
    locale,
    userParts,
    textOnlyUserText,
    extraSystem,
  );

  if (speakingBandsLookUniformlyScored(feedback.criteria)) {
    // Bands-only second look (~50 output tokens) instead of regenerating the
    // whole feedback JSON — the full re-run doubled scoring time (~12s → ~25s).
    try {
      feedback = await rescoreSpeakingBandsOnly(openai, feedback, textOnlyUserText);
    } catch {
      /* keep first pass */
    }
  }

  let shareId: string | undefined;
  if (input.persist !== false) {
    try {
      const db = supabaseForUserData();
      const { meta } = await getPracticeMeta(db, input.questionId);
      const upserted = await upsertSpeakingPublicShare(db, {
        questionId: input.questionId,
        questionText: input.question,
        part: input.part,
        topicName: input.topicName,
        transcript,
        audioPath: resolvedAudioPath || "",
        durationSec: fluency.durationSec,
        feedback,
        fluency,
        existingShareId: meta.shareId,
      });
      shareId = upserted.shareId;
      await persistPracticeDraftAndShare(db, {
        questionId: input.questionId,
        draft: transcript,
        shareId,
        ...(resolvedAudioPath ? { lastAudioPath: resolvedAudioPath } : {}),
      });

      const { data: existing } = await db
        .from("ielts_practice")
        .select("history,meta")
        .eq("question_id", input.questionId)
        .maybeSingle();
      const history = Array.isArray(existing?.history) ? existing.history : [];
      const prevMeta =
        existing?.meta && typeof existing.meta === "object" && !Array.isArray(existing.meta)
          ? (existing.meta as Record<string, unknown>)
          : {};
      const attempt = {
        answer: transcript,
        overall_band: feedback.overall_band,
        score: feedback.overall_band,
        feedbackDetail: feedback,
        shareId,
        audioPath: resolvedAudioPath || undefined,
        fluency,
        practicedAt: new Date().toISOString(),
      };
      await db.from("ielts_practice").upsert(
        {
          question_id: input.questionId,
          draft: transcript,
          history: [attempt, ...history],
          meta: {
            ...prevMeta,
            shareId,
            lastTranscript: transcript,
            ...(resolvedAudioPath ? { lastAudioPath: resolvedAudioPath } : {}),
          },
        },
        { onConflict: "question_id" },
      );
    } catch (persistErr) {
      console.error("scoreSpeakingAnswer persist:", persistErr);
    }
  }

  return {
    feedback,
    transcript,
    fluency,
    shareId,
    audioPath: resolvedAudioPath || undefined,
  };
}
