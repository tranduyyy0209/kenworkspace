import OpenAI from "openai";
import { z } from "zod";
import {
  buildLessonVoiceScript,
  estimateVoiceDurationSec,
  resolveNonOverlappingVoiceTimeline,
  splitSpeechChunks,
  type LessonVoiceMessage,
  type LessonVoiceSegment,
} from "@/lib/preply-lesson-voice-script";

const segmentSchema = z.object({
  segments: z.array(
    z.object({
      role: z.enum(["teacher", "student"]),
      text: z.string().min(20).max(500),
    }),
  ),
});

/** Target spoken seconds as fraction of lesson (50p ≈ 44 min speech). */
export function lectureSpeechFillRatio(durationSec: number): number {
  if (durationSec <= 26 * 60) return 0.62;
  if (durationSec <= 55 * 60) return 0.88;
  return 0.9;
}

function segmentTargetCount(durationSec: number): number {
  const fill = lectureSpeechFillRatio(durationSec);
  const targetSpeechSec = durationSec * fill;
  const avgSec = 22;
  return Math.min(
    220,
    Math.max(60, Math.ceil(targetSpeechSec / avgSec)),
  );
}

function chatTranscriptForPrompt(messages: LessonVoiceMessage[]): string {
  return messages
    .filter((m) => m.text.trim())
    .map((m) => {
      const t = m.text.replace(/\s+/g, " ").trim().slice(0, 600);
      const at =
        typeof m.atSec === "number" ? ` @${Math.round(m.atSec / 60)}m` : "";
      return `[${m.role}${at}] ${t}`;
    })
    .join("\n");
}

/** Expand sparse AI/rule segments until ~fill ratio of lesson duration. */
export function padLectureToTargetDuration(
  segments: LessonVoiceSegment[],
  durationSec: number,
): LessonVoiceSegment[] {
  const targetSec = durationSec * lectureSpeechFillRatio(durationSec);
  let tutors = segments.filter((s) => s.role === "teacher");
  const students = segments.filter((s) => s.role === "student");
  if (tutors.length === 0) return segments;

  let guard = 0;
  while (
    tutors.reduce(
      (n, s) => n + estimateVoiceDurationSec(s.text),
      0,
    ) < targetSec &&
    guard < 600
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

async function generateLectureViaOpenAi(
  messages: LessonVoiceMessage[],
  durationSec: number,
): Promise<LessonVoiceSegment[] | null> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;

  const n = segmentTargetCount(durationSec);
  const minutes = Math.round(durationSec / 60);
  const speechMin = Math.round((durationSec * lectureSpeechFillRatio(durationSec)) / 60);
  const transcript = chatTranscriptForPrompt(messages);

  const openai = new OpenAI({ apiKey });
  const model = process.env.OPENAI_MODEL || "gpt-4.1-mini";

  try {
    const response = await openai.responses.create({
      model,
      input: [
        {
          role: "system",
          content: `You write a FULL spoken lesson for a Preply tutor — dense continuous teaching like a real 50-minute class.
Voice is the main channel. Expand every topic from the chat into spoken explanations, examples, and step-by-step reasoning.
Do NOT say "check chat", "take your time", "type in chat", or other meta filler.
Teacher segments dominate (~95%). Student segments only brief realistic replies (max ${Math.max(3, Math.round(n * 0.06))} total).
Each segment must be 280-400 characters of substantive speech.`,
        },
        {
          role: "user",
          content: `Lesson length: ${minutes} minutes. Target ~${speechMin} minutes of tutor speech.
Generate exactly ${n} segments in order (mostly teacher).

CHAT THREAD — turn this into a full lecture:
${transcript}

Return JSON only.`,
        },
      ],
      temperature: 0.85,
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
                minItems: Math.min(n, 40),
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

    const segs: LessonVoiceSegment[] = parsed.data.segments.map((s, i) => ({
      role: s.role,
      text: s.text.trim(),
      atSec: i,
    }));

    return segs.filter((s) => s.text.length >= 20);
  } catch (e) {
    console.warn(
      "[preply-lecture] OpenAI:",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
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

  const targetSec = d * lectureSpeechFillRatio(d);
  let tutors = segments.filter((s) => s.role === "teacher");
  const students = segments.filter((s) => s.role === "student");
  while (
    tutors.reduce((n, s) => n + estimateVoiceDurationSec(s.text), 0) >
      targetSec + 120 &&
    tutors.length > 30
  ) {
    tutors.pop();
  }
  segments = [...tutors, ...students];

  segments = resolveNonOverlappingVoiceTimeline(segments, d);

  const speechSec = segments
    .filter((s) => s.role === "teacher")
    .reduce((n, s) => n + estimateVoiceDurationSec(s.text), 0);

  console.log(
    `[preply-lecture] ${segments.length} segments, ~${Math.round(speechSec / 60)} min tutor speech / ${Math.round(d / 60)} min lesson`,
  );

  return segments;
}
