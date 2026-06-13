import { z } from "zod";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import type { Part2TopicType } from "@/lib/speaking-part2-guide";
import type { SpeakingMission, SpeakingMissionEval } from "@/lib/speaking-missions";

export const speakingMissionsActionSchema = z.enum([
  "generate",
  "evaluate",
  "topic_vocab",
]);

export const speakingMissionsRequestSchema = z.object({
  action: speakingMissionsActionSchema,
  part: z.enum(["1", "2", "3"]),
  questionText: z.string().min(1).max(4000),
  transcript: z.string().max(8000).optional(),
  locale: z.enum(["en", "vi"]).optional(),
  part2Type: z
    .enum(["experience", "people", "place", "activity"])
    .optional(),
  missions: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        label: z.string().min(1).max(200),
        template: z.string().max(800).optional(),
      }),
    )
    .optional(),
});

export type SpeakingMissionsRequest = z.infer<typeof speakingMissionsRequestSchema>;

export const speakingMissionEvalSchema = z.object({
  id: z.string(),
  covered: z.boolean(),
  hint: z.string().max(300).optional(),
});

export const speakingMissionsResponseSchema = z.object({
  missions: z
    .array(
      z.object({
        id: z.string(),
        label: z.string(),
        template: z.string().optional(),
      }),
    )
    .optional(),
  evaluations: z.array(speakingMissionEvalSchema).optional(),
  topicLabel: z.string().max(120).optional(),
  ideas: z
    .array(
      z.object({
        word: z.string().max(80),
        note: z
          .object({
            en: z.string().max(200),
            vi: z.string().max(200),
          })
          .optional(),
      }),
    )
    .optional(),
  reasons: z
    .array(
      z.object({
        word: z.string().max(80),
        note: z
          .object({
            en: z.string().max(200),
            vi: z.string().max(200),
          })
          .optional(),
      }),
    )
    .optional(),
  words: z
    .array(
      z.object({
        word: z.string().max(80),
        note: z
          .object({
            en: z.string().max(200),
            vi: z.string().max(200),
          })
          .optional(),
      }),
    )
    .optional(),
});

export function buildSpeakingMissionsSystemPrompt(locale: "en" | "vi"): string {
  const lang = locale === "vi" ? "Vietnamese" : "English";
  return `You are an IELTS Speaking coach for Band 6 students.
Respond in JSON only. Use ${lang} for labels and hints.
Be generous but fair when marking "covered" — partial coverage counts if the idea is clearly present.
Keep hints short (one sentence) and actionable.`;
}

export function buildSpeakingMissionsUserPrompt(
  req: SpeakingMissionsRequest,
): string {
  const partLabel =
    req.part === "1" ? "Part 1" : req.part === "2" ? "Part 2" : "Part 3";

  if (req.action === "generate") {
    return `${partLabel} question:
${req.questionText}

Return JSON:
{
  "missions": [
    { "id": "stable_snake_case_id", "label": "short mission label for checklist" }
  ]
}

Rules:
- Part 1: 3 missions (direct answer, explain/reason, example/detail) — adapt labels to THIS question.
- Part 3: 3–4 missions (opinion, reason, extra idea, optional result) — adapt labels to THIS question.
- Do NOT return more than 4 missions.
- IDs must be stable snake_case (e.g. "main_reason", "personal_example").`;
  }

  if (req.action === "topic_vocab") {
    const lang = req.locale === "vi" ? "Vietnamese" : "English";
    return `${partLabel} question:
${req.questionText}

Return JSON:
{
  "topicLabel": "short topic name in ${lang}",
  "ideas": [
    { "word": "concrete thing to mention", "note": { "en": "optional hint", "vi": "optional hint" } }
  ],
  "reasons": [
    { "word": "why / description word", "note": { "en": "optional hint", "vi": "optional hint" } }
  ]
}

Rules:
- Band 5.5–6.5 learners are stuck on WHAT to say — give content, not discourse markers.
- ideas: 4–6 concrete answers (nouns, places, people, examples) for THIS question.
  Example for "What's your favourite fruit?": mango, watermelon, banana, orange.
- reasons: 4–6 why/detail words (adjectives, short phrases): sweet, juicy, easy to buy, healthy, cheap.
- Do NOT include: to be honest, actually, for instance, generally speaking, I suppose, it depends.
- Notes are optional one-line hints in ${lang}.`;
  }

  const missionLines = (req.missions ?? [])
    .map(
      (m) =>
        `- id: ${m.id}\n  label: ${m.label}${m.template ? `\n  template: ${m.template}` : ""}`,
    )
    .join("\n");

  return `${partLabel} question:
${req.questionText}

Checklist missions:
${missionLines}

Candidate transcript:
${req.transcript?.trim() || "(empty)"}

Return JSON:
{
  "evaluations": [
    { "id": "mission_id", "covered": true|false, "hint": "optional short tip if not covered" }
  ]
}

Include every mission id exactly once.`;
}

export function parseSpeakingMissionsResponse(
  raw: string,
  expectedIds?: string[],
): {
  missions?: SpeakingMission[];
  evaluations?: SpeakingMissionEval[];
  topicLabel?: string;
  ideas?: { word: string; note?: { en: string; vi: string } }[];
  reasons?: { word: string; note?: { en: string; vi: string } }[];
  words?: { word: string; note?: { en: string; vi: string } }[];
} {
  const parsed = JSON.parse(raw) as unknown;
  const result = speakingMissionsResponseSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("invalid_missions_json");
  }

  const out: {
    missions?: SpeakingMission[];
    evaluations?: SpeakingMissionEval[];
    topicLabel?: string;
    ideas?: { word: string; note?: { en: string; vi: string } }[];
    reasons?: { word: string; note?: { en: string; vi: string } }[];
    words?: { word: string; note?: { en: string; vi: string } }[];
  } = {};

  if (result.data.missions?.length) {
    out.missions = result.data.missions;
  }

  if (result.data.topicLabel) {
    out.topicLabel = result.data.topicLabel;
  }

  if (result.data.ideas?.length) {
    out.ideas = result.data.ideas;
  }

  if (result.data.reasons?.length) {
    out.reasons = result.data.reasons;
  }

  if (result.data.words?.length) {
    out.words = result.data.words;
  }

  if (result.data.evaluations?.length) {
    out.evaluations = result.data.evaluations;
    if (expectedIds?.length) {
      const byId = new Map(out.evaluations.map((e) => [e.id, e]));
      out.evaluations = expectedIds.map(
        (id) =>
          byId.get(id) ?? {
            id,
            covered: false,
            hint: undefined,
          },
      );
    }
  }

  return out;
}

export function heuristicMissionEval(
  missions: SpeakingMission[],
  transcript: string,
  part: SpeakingPart,
): SpeakingMissionEval[] {
  const text = transcript.trim().toLowerCase();
  const words = text.split(/\s+/).filter(Boolean);
  const wordCount = words.length;

  return missions.map((m, index) => {
    if (wordCount < 8) {
      return {
        id: m.id,
        covered: index === 0 && wordCount >= 3,
        hint: wordCount < 8 ? "Try to speak a bit longer." : undefined,
      };
    }

    const minWordsForIndex =
      part === "2"
        ? [5, 15, 35, 55, 75][index] ?? 20 + index * 15
        : 8 + index * 12;

    const covered = wordCount >= minWordsForIndex;
    return {
      id: m.id,
      covered,
      hint: covered ? undefined : `Aim to cover: ${m.label.toLowerCase()}.`,
    };
  });
}

export type { SpeakingPart, Part2TopicType };
