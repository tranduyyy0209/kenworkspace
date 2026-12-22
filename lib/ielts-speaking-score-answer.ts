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
import type { SpeakingFluencyMetrics, SpeechMetrics } from "@/lib/ielts-speaking-fluency";
import { loadSpeechMetrics, saveSpeechMetrics } from "@/lib/ielts-speaking-speech-store";
import { supabaseForUserData } from "@/lib/supabase-server";
import { transcribeSpeakingAudio } from "@/lib/ielts-speaking-transcribe";

function isAudioOnlyModel(model: string): boolean {
  return /audio|realtime/i.test(model);
}

/**
 * Scoring listens to the audio only when OPENAI_SPEAKING_AUDIO_SCORING=1 (the
 * audio models cost many times more). By default the answer is scored from the
 * transcript plus the hesitation measured on the recording (fillers, pauses).
 */
function feedbackAudioModel(): string | null {
  if (process.env.OPENAI_SPEAKING_AUDIO_SCORING !== "1") return null;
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
    process.env.OPENAI_SPEAKING_TEXT_MODEL?.trim(),
    "gpt-4.1-mini",
  ];
  for (const m of candidates) {
    if (m && !isAudioOnlyModel(m)) return m;
  }
  return "gpt-4.1-mini";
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

  // Text only: two halves in parallel. One call writing the whole JSON takes
  // 25–30 s on gpt-4.1-mini, past Netlify's 30 s limit; each half takes ~12 s.
  if (userParts.every((p) => p.type === "text")) {
    return requestSpeakingFeedbackInHalves(openai, model, system, userParts, locale);
  }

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

/**
 * The bands need the stronger model (gpt-4.1-mini gives 6 / 6 / 6 / 6 to almost
 * anything); the edits and model answer are fine on the mini model.
 */
function speakingBandsModel(): string {
  return process.env.OPENAI_SPEAKING_SCORE_MODEL?.trim() || "gpt-4.1";
}

const SPEAKING_HALVES = [
  {
    keys: ["overall_band", "criteria", "next_steps"],
    maxTokens: 1800,
    strong: true,
  },
  {
    keys: ["edits", "improved_answer"],
    maxTokens: 2000,
    strong: false,
  },
] as const;

async function requestSpeakingFeedbackInHalves(
  openai: OpenAI,
  model: string,
  system: string,
  userParts: ChatCompletionContentPart[],
  locale: "en" | "vi",
): Promise<SpeakingFeedbackResult> {
  const userText = userParts.map((p) => (p.type === "text" ? p.text : "")).join("\n\n");
  const results = await Promise.allSettled(
    SPEAKING_HALVES.map(async (half) => {
      const response = await openai.chat.completions.create({
        model: half.strong ? speakingBandsModel() : model,
        temperature: half.strong ? 0.2 : 0.35,
        messages: [
          { role: "system", content: system },
          {
            role: "user",
            content: `${userText}\n\nTHIS REQUEST: return ONLY a JSON object with the keys ${half.keys
              .map((k) => `"${k}"`)
              .join(", ")} (same shapes as above). Leave every other key out.${
              locale === "vi" ? " Write every comment in Vietnamese." : ""
            }`,
          },
        ],
        response_format: { type: "json_object" },
        max_tokens: half.maxTokens,
      });
      const raw = response.choices[0]?.message?.content?.trim();
      if (!raw) throw new Error("empty_response");
      return JSON.parse(raw) as Record<string, unknown>;
    }),
  );
  const [scores, rewrite] = results;
  if (scores.status === "rejected") throw scores.reason;
  const merged: Record<string, unknown> = {
    edits: [],
    improved_answer:
      locale === "vi"
        ? "(Lần này chưa tạo được bài nói mẫu. Bấm chấm lại để xem.)"
        : "(The model answer could not be made this time. Score again to see it.)",
    ...(rewrite.status === "fulfilled" ? rewrite.value : {}),
    ...scores.value,
  };
  if (rewrite.status === "rejected") {
    console.warn("speaking feedback: edits / model answer half failed", rewrite.reason);
  }
  return parseSpeakingFeedbackJson(JSON.stringify(merged));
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
  // Fillers / pauses measured when the recording was uploaded (or just now).
  let speech: SpeechMetrics | null = resolvedAudioPath ? await loadSpeechMetrics(resolvedAudioPath) : null;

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
      speech = tr.speech ?? speech;
      if (tr.speech) void saveSpeechMetrics(resolvedAudioPath, tr.speech);
    }

    const fluencyForAudio = computeSpeakingFluency(transcript, durationSec, speech);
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

  const fluency = computeSpeakingFluency(transcript, durationSec, speech);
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
