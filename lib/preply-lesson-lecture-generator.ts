import OpenAI from "openai";
import { z } from "zod";
import {
  lectureSpeechFillRatio,
  segmentTargetCount,
  speechTargetSec,
} from "@/lib/preply-lesson-voice-density";
import {
  buildLessonVoiceScript,
  densifyTutorSpeechForLesson,
  estimateVoiceDurationSec,
  resolveNonOverlappingVoiceTimeline,
  splitSpeechChunks,
  type LessonVoiceMessage,
  type LessonVoiceSegment,
} from "@/lib/preply-lesson-voice-script";

export { lectureSpeechFillRatio, speechTargetSec } from "@/lib/preply-lesson-voice-density";

const segmentSchema = z.object({
  segments: z.array(
    z.object({
      role: z.enum(["teacher", "student"]),
      text: z.string().min(20).max(1000),
    }),
  ),
});

const AI_BATCH_SIZE = 45;

function estimatedTutorSpeechSec(segments: LessonVoiceSegment[]): number {
  return segments
    .filter((s) => s.role === "teacher")
    .reduce((n, s) => n + estimateVoiceDurationSec(s.text), 0);
}

function chatTranscriptForPrompt(messages: LessonVoiceMessage[]): string {
  return messages
    .filter((m) => m.text.trim())
    .map((m) => {
      const t = m.text.replace(/\s+/g, " ").trim().slice(0, 2400);
      const at =
        typeof m.atSec === "number" ? ` @${Math.round(m.atSec / 60)}m` : "";
      return `[${m.role}${at}] ${t}`;
    })
    .join("\n");
}

/** Expand tutor speech until estimated playback reaches targetSec. */
function padTutorSpeechToEstimatedSec(
  segments: LessonVoiceSegment[],
  targetSec: number,
): LessonVoiceSegment[] {
  let tutors = segments.filter((s) => s.role === "teacher");
  const students = segments.filter((s) => s.role === "student");
  if (tutors.length === 0) return segments;

  let guard = 0;
  while (
    tutors.reduce(
      (n, s) => n + estimateVoiceDurationSec(s.text),
      0,
    ) < targetSec &&
    guard < 6000
  ) {
    guard += 1;
    const src = tutors[guard % tutors.length]!;
    const chunks = splitSpeechChunks(src.text);
    for (const chunk of chunks) {
      if (chunk.length < 40) continue;
      tutors.push({
        role: "teacher",
        atSec: src.atSec,
        text: chunk,
      });
      const total = tutors.reduce(
        (n, s) => n + estimateVoiceDurationSec(s.text),
        0,
      );
      if (total >= targetSec) break;
    }
  }

  return [...tutors, ...students];
}

/** Expand sparse segments until ~fill ratio of lesson duration. */
export function padLectureToTargetDuration(
  segments: LessonVoiceSegment[],
  durationSec: number,
): LessonVoiceSegment[] {
  return padTutorSpeechToEstimatedSec(segments, speechTargetSec(durationSec));
}

/**
 * Pad tutor speech to fill a fraction of lesson wall clock (free TTS path).
 * Default ~72% of lesson time is tutor audio (+ gaps between segments).
 */
export function padLectureToWallClockFill(
  segments: LessonVoiceSegment[],
  durationSec: number,
  fillRatio = 0.72,
): LessonVoiceSegment[] {
  const d = Math.max(60, durationSec);
  const env = process.env.PREPLY_LESSON_VOICE_WALL_FILL?.trim();
  const parsed = env ? Number(env) : fillRatio;
  const ratio =
    Number.isFinite(parsed) && parsed > 0.2 && parsed <= 0.95 ? parsed : fillRatio;
  return padTutorSpeechToEstimatedSec(segments, Math.round(d * ratio));
}

async function generateLectureBatch(
  openai: OpenAI,
  model: string,
  messages: LessonVoiceMessage[],
  durationSec: number,
  batchCount: number,
  batchIndex: number,
  prior: LessonVoiceSegment[],
): Promise<LessonVoiceSegment[] | null> {
  const minutes = Math.round(durationSec / 60);
  const speechMin = Math.round(speechTargetSec(durationSec) / 60);
  const transcript = chatTranscriptForPrompt(messages);
  const studentCap = Math.max(2, Math.round(batchCount * 0.05));
  const priorTail = prior
    .slice(-6)
    .map((s) => `[${s.role}] ${s.text.slice(0, 200)}`)
    .join("\n");

  try {
    const response = await openai.responses.create({
      model,
      input: [
        {
          role: "system",
          content: `You write a COMPLETE spoken university-style lecture for Preply — tutor talks nonstop like a real 50-minute class recording.
Turn every chat topic into long explanations: definitions, intuition, worked examples, common mistakes, practice prompts, summaries.
Never say "check chat", "type in chat", "take your time", or meta filler.
~97% teacher. Student: max ${studentCap} very short replies in this batch only.
Each segment: 450-950 characters of dense teaching speech. Never repeat prior lines.`,
        },
        {
          role: "user",
          content: `Class slot: ${minutes} min on calendar. Generate ~${speechMin} minutes of CONTINUOUS tutor speech total across all batches.
Batch ${batchIndex + 1}: exactly ${batchCount} NEW segments (continue the full lecture — do not wrap up early).

CHAT SOURCE:
${transcript}
${priorTail ? `\nRECENT SPEECH (do not repeat):\n${priorTail}` : ""}

Return JSON only.`,
        },
      ],
      temperature: 0.88,
      text: {
        format: {
          type: "json_schema",
          name: "lesson_lecture_voice",
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              segments: {
                type: "array",
                minItems: Math.min(batchCount, 12),
                maxItems: batchCount,
                items: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    role: { type: "string", enum: ["teacher", "student"] },
                    text: { type: "string" },
                  },
                  required: ["role", "text"],
                },
              },
            },
            required: ["segments"],
          },
        },
      },
    });

    const raw = response.output_text;
    const json = JSON.parse(raw) as unknown;
    const parsed = segmentSchema.safeParse(json);
    if (!parsed.success) return null;

    return parsed.data.segments
      .map((s) => ({
        role: s.role,
        text: s.text.trim(),
        atSec: 0,
      }))
      .filter((s) => s.text.length >= 20);
  } catch (e) {
    console.warn(
      "[preply-lecture] OpenAI batch:",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}

async function generateLectureViaOpenAi(
  messages: LessonVoiceMessage[],
  durationSec: number,
): Promise<LessonVoiceSegment[] | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const totalN = segmentTargetCount(durationSec);
  const targetSpeech = speechTargetSec(durationSec);
  const openai = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";
  const all: LessonVoiceSegment[] = [];
  let emptyBatches = 0;

  while (
    all.length < totalN &&
    estimatedTutorSpeechSec(all) < targetSpeech * 0.9
  ) {
    const batchCount = Math.min(AI_BATCH_SIZE, totalN - all.length);
    const batch = await generateLectureBatch(
      openai,
      model,
      messages,
      durationSec,
      batchCount,
      Math.floor(all.length / AI_BATCH_SIZE),
      all,
    );
    if (!batch?.length) {
      emptyBatches += 1;
      if (emptyBatches >= 4) break;
      continue;
    }
    emptyBatches = 0;
    all.push(...batch);
  }

  return all.length >= 20 ? all : null;
}

/**
 * Full lesson voice script — AI lecture when possible, else ultra-dense chat expansion.
 */
export async function buildFullLessonVoiceScript(
  messages: LessonVoiceMessage[],
  durationSec: number,
): Promise<LessonVoiceSegment[]> {
  const d = Math.max(60, durationSec);

  let segments: LessonVoiceSegment[] | null = await generateLectureViaOpenAi(
    messages,
    d,
  );

  if (!segments || segments.length < 20) {
    segments = buildLessonVoiceScript(messages, d);
  }

  segments = padLectureToTargetDuration(segments, d);
  segments = densifyTutorSpeechForLesson(segments, d);

  segments = resolveNonOverlappingVoiceTimeline(segments, d);

  const speechSec = segments
    .filter((s) => s.role === "teacher")
    .reduce((n, s) => n + estimateVoiceDurationSec(s.text), 0);

  console.log(
    `[preply-lecture] ${segments.length} segments, ~${Math.round(speechSec / 60)} min tutor speech (target ~${Math.round(speechTargetSec(d) / 60)} min, ${Math.round(d / 60)} min class)`,
  );

  return segments;
}
