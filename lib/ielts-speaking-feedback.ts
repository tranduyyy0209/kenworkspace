import { z } from "zod";
import {
  clampIeltsBand,
  formatIeltsBand,
} from "@/lib/ielts-writing-feedback";
import type { SpeakingFluencyMetrics } from "@/lib/ielts-speaking-fluency";

export { clampIeltsBand, formatIeltsBand };

export type SpeakingPart = "1" | "2" | "3";

export const speakingFeedbackRequestSchema = z
  .object({
    audioPath: z.string().min(3).max(500).optional(),
    questionId: z.string().min(1).max(120),
    question: z.string().min(3).max(8000),
    part: z.enum(["1", "2", "3"]),
    topicName: z.string().max(200).optional(),
    transcript: z.string().min(2).max(20_000).optional(),
    locale: z.enum(["en", "vi"]).optional(),
    durationSec: z.number().positive().max(600).optional(),
  })
  .refine((d) => Boolean(d.audioPath?.trim() || d.transcript?.trim()), {
    message: "audioPath or transcript required",
  });

function parseBandValue(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return clampIeltsBand(raw);
  }
  if (typeof raw === "string") {
    const n = Number.parseFloat(raw.trim());
    if (Number.isFinite(n)) return clampIeltsBand(n);
  }
  throw new Error("invalid_band");
}

const bandSchema = z
  .union([z.number(), z.string()])
  .transform((v) => parseBandValue(v));

const criterionSchema = z.object({
  band: bandSchema,
  summary: z.string(),
  strengths: z.array(z.string()).max(6),
  to_improve: z.array(z.string()).max(8),
});

export type SpeakingFeedbackCriterion = z.infer<typeof criterionSchema>;

const editFocusSchema = z.enum([
  "fluency",
  "vocabulary",
  "grammar",
  "pronunciation",
  "content",
]);

export const speakingEditSchema = z.object({
  quote: z.string(),
  issue: z.string(),
  suggestion: z.string(),
  focus: editFocusSchema,
});

export const speakingFeedbackResponseSchema = z.object({
  overall_band: bandSchema.optional(),
  criteria: z.object({
    fluency_coherence: criterionSchema,
    lexical_resource: criterionSchema,
    grammatical_range: criterionSchema,
    pronunciation: criterionSchema,
  }),
  edits: z
    .array(
      speakingEditSchema,
    )
    .max(12),
  next_steps: z.array(z.string()).max(8),
  improved_answer: z.string().min(20).max(6000),
});

export type SpeakingFeedbackResult = {
  overall_band: number;
  criteria: {
    fluency_coherence: SpeakingFeedbackCriterion;
    lexical_resource: SpeakingFeedbackCriterion;
    grammatical_range: SpeakingFeedbackCriterion;
    pronunciation: SpeakingFeedbackCriterion;
  };
  edits: z.infer<typeof speakingFeedbackResponseSchema>["edits"];
  next_steps: string[];
  /** Full model answer for the learner's next recording attempt. */
  improved_answer: string;
};

/** The mistakes and better version of one answer; its bands come from the whole part. */
export type SpeakingRewrite = Pick<SpeakingFeedbackResult, "edits" | "improved_answer">;

export function withPartBands(
  rewrite: SpeakingRewrite,
  bands: Pick<SpeakingFeedbackResult, "overall_band" | "criteria">,
): SpeakingFeedbackResult {
  return {
    overall_band: bands.overall_band,
    criteria: bands.criteria,
    edits: rewrite.edits,
    next_steps: Object.values(bands.criteria).flatMap((c) => c.to_improve.slice(0, 1)),
    improved_answer: rewrite.improved_answer,
  };
}

/** The rewrite of a saved attempt, whether or not its part has bands yet. */
export function speakingRewriteFromAttempt(attempt: unknown): SpeakingRewrite | null {
  const scored = speakingFeedbackFromAttempt(attempt);
  if (scored) return scored;
  const r = (attempt as { rewrite?: Partial<SpeakingRewrite> } | null | undefined)?.rewrite;
  return r && Array.isArray(r.edits) && typeof r.improved_answer === "string"
    ? { edits: r.edits, improved_answer: r.improved_answer }
    : null;
}

function listSpeakingCriterionBands(
  criteria: SpeakingFeedbackResult["criteria"],
): number[] {
  return [
    criteria.fluency_coherence.band,
    criteria.lexical_resource.band,
    criteria.grammatical_range.band,
    criteria.pronunciation.band,
  ];
}

/** Speaking band from its four criteria: the average, down to the nearest half (6, 6, 6, 7 → 6). */
export function speakingOverallBand(criteria: SpeakingFeedbackResult["criteria"]): number {
  const bands = listSpeakingCriterionBands(criteria);
  return roundSpeakingBand(bands.reduce((sum, b) => sum + b, 0) / bands.length);
}

/** Down to the nearest half band. */
export function roundSpeakingBand(x: number): number {
  return Math.min(9, Math.max(0, Math.floor(x * 2 + 1e-6) / 2));
}

/** Overall for several answers or parts: the average of the four criteria over all of them. */
export function overallBandFromFeedbacks(feedbacks: SpeakingFeedbackResult[]): number | null {
  if (feedbacks.length === 0) return null;
  const bands = feedbacks.flatMap((f) => listSpeakingCriterionBands(f.criteria));
  return roundSpeakingBand(bands.reduce((sum, b) => sum + b, 0) / bands.length);
}

/** Overall for a test: every part counts the same, however many questions it has. */
export function overallBandFromParts(feedbacksByPart: SpeakingFeedbackResult[][]): number | null {
  const means = feedbacksByPart
    .filter((part) => part.length > 0)
    .map((part) => {
      const bands = part.flatMap((f) => listSpeakingCriterionBands(f.criteria));
      return bands.reduce((sum, b) => sum + b, 0) / bands.length;
    });
  return means.length ? roundSpeakingBand(means.reduce((sum, b) => sum + b, 0) / means.length) : null;
}

/** The criteria of a part judged as a whole (every answer carries the same); null when scored answer by answer. */
export function wholePartCriteria(feedbacks: SpeakingFeedbackResult[]): SpeakingFeedbackResult["criteria"] | null {
  const [first, ...rest] = feedbacks.map((f) => f.criteria);
  if (!first) return null;
  const same = (Object.keys(first) as (keyof typeof first)[]).every((k) =>
    rest.every((c) => c[k].band === first[k].band && c[k].summary === first[k].summary),
  );
  return same ? first : null;
}

export type SpeakingCriteriaBandAverages = {
  fluency_coherence: number;
  lexical_resource: number;
  grammatical_range: number;
  pronunciation: number;
};

/** Mean of each criterion across multiple scored answers. */
export function averageCriteriaBandsFromFeedbacks(
  feedbacks: SpeakingFeedbackResult[],
): SpeakingCriteriaBandAverages | null {
  if (feedbacks.length === 0) return null;
  const mean = (pick: (f: SpeakingFeedbackResult) => number) =>
    clampIeltsBand(
      feedbacks.reduce((sum, f) => sum + pick(f), 0) / feedbacks.length,
    );
  return {
    fluency_coherence: mean((f) => f.criteria.fluency_coherence.band),
    lexical_resource: mean((f) => f.criteria.lexical_resource.band),
    grammatical_range: mean((f) => f.criteria.grammatical_range.band),
    pronunciation: mean((f) => f.criteria.pronunciation.band),
  };
}

/** Parse stored attempt feedback when criteria breakdown is available. */
export function speakingFeedbackFromAttempt(
  attempt: unknown,
): SpeakingFeedbackResult | null {
  if (!attempt || typeof attempt !== "object" || Array.isArray(attempt)) {
    return null;
  }
  const detail = (attempt as { feedbackDetail?: unknown }).feedbackDetail;
  if (!detail || typeof detail !== "object" || Array.isArray(detail)) {
    return null;
  }
  const fb = detail as SpeakingFeedbackResult;
  if (
    typeof fb.overall_band !== "number" ||
    !fb.criteria?.fluency_coherence?.band ||
    !fb.criteria?.lexical_resource?.band ||
    !fb.criteria?.grammatical_range?.band ||
    !fb.criteria?.pronunciation?.band
  ) {
    return null;
  }
  return fb;
}

export function buildSpeakingFeedbackSystemPrompt(
  part: SpeakingPart,
  locale: "en" | "vi",
  textOnlyScoring = false,
): string {
  const lang =
    locale === "vi"
      ? "Write all feedback in Vietnamese (keep IELTS terms in English when natural)."
      : "Write all feedback in English.";

  const partFocus =
    part === "1"
      ? `IELTS Speaking PART 1: short personal answers. Expect concise, natural replies (not essay length).`
      : part === "2"
        ? `IELTS Speaking PART 2: long turn (cue card). Judge structure (introduction, each bullet, conclusion), timing/development, and relevance to all prompts on the card.`
        : `IELTS Speaking PART 3: abstract discussion. Judge depth, development, and ability to explain/compare/analyse — not one-word answers.`;

  return `You are an experienced IELTS Speaking coach. The learner is practising BEFORE a human tutor reviews them.

${partFocus}

${lang}

${
    textOnlyScoring
      ? `AUDIO NOT AVAILABLE — use the transcript and the fluency metrics only:
- The transcript has been tidied (fillers removed); when the metrics say "measured on the recording", trust those numbers for fillers, pauses and restarts and use them in Fluency & Coherence.
- Judge pronunciation from transcript cues (likely mishearings by the speech-to-text, odd word forms) and score conservatively; do not go above the Fluency band + 1.
- Note in the pronunciation summary that this is a text-based estimate, not from listening.`
      : `YOU MUST LISTEN TO THE AUDIO:
- Pronunciation must be judged from what you HEAR (stress, clarity, intonation, chunking, intelligibility) — not guessed from transcript alone.
- Also use the transcript and fluency metrics for content, grammar, and vocabulary.
- If audio is unclear, say so briefly in pronunciation summary and score conservatively.`
  }

BAND ESTIMATES (required — strict examiner, not a comfort coach):
- Use WHOLE NUMBER bands ONLY: 4, 5, 6, 7, 8, 9. Do NOT use 4.5, 5.5, 6.5 or any decimal — only integers.
- Score each criterion INDEPENDENTLY. Criteria rarely all land on the same band — e.g. FC=6, LR=5, GR=6, PR=5 is realistic.
- Do NOT give the same score to all four criteria unless genuinely equal (rare).
- If unsure between two adjacent bands, choose the LOWER.
- Set overall_band as the average of the four criteria, rounded to the nearest whole number.

OTHER RULES:
- "suggestion" in edits = short fix only (max 2 sentences).
- Quote short phrases from the transcript in "quote" when possible.
- 4–10 edits when the answer is long enough; fewer if short.
- next_steps = 3–6 actionable bullets for the next recording (not generic study advice).
- improved_answer = ONE complete spoken answer they can practise on their NEXT recording (natural speech, not essay tone):
  · Part 1: 3–5 sentences, ~40–70 words, personal and fluent.
  · Part 2: cover the cue topic AND every bullet on the card; ~150–220 words; clear intro, each point, brief close.
  · Part 3: 4–6 developed sentences, ~80–120 words, abstract but clear.
  Address the same question; do not copy their transcript — show a stronger Band 6.5–7.0 style version.
- Keep band numbers in JSON only — not inside summary text.

Four criteria (JSON keys):
1. fluency_coherence — Fluency & Coherence
2. lexical_resource — Lexical Resource
3. grammatical_range — Grammatical Range & Accuracy
4. pronunciation — Pronunciation${textOnlyScoring ? " (text-based estimate)" : " (from audio)"}

Return ONLY valid JSON matching the user schema.`;
}

export function buildSpeakingFeedbackUserText(
  part: SpeakingPart,
  question: string,
  transcript: string,
  fluency: SpeakingFluencyMetrics,
  opts?: { writtenDiary?: boolean },
): string {
  const answerLabel = opts?.writtenDiary
    ? "WRITTEN ANSWER (diary — practising Part 2 in writing):"
    : "TRANSCRIPT (from speech recognition — may have minor errors):";

  return `Return JSON in this exact shape (IMPORTANT: all band values MUST be whole integers only — 4, 5, 6, 7, 8, or 9 — NO decimals, NO half-bands like 5.5 or 6.5):
{
  "overall_band": number (whole integer e.g. 6),
  "criteria": {
    "fluency_coherence": { "band": number (whole integer e.g. 5), "summary": string, "strengths": string[], "to_improve": string[] },
    "lexical_resource": { "band": number (whole integer e.g. 6), "summary": string, "strengths": string[], "to_improve": string[] },
    "grammatical_range": { "band": number (whole integer e.g. 5), "summary": string, "strengths": string[], "to_improve": string[] },
    "pronunciation": { "band": number (whole integer e.g. 6), "summary": string, "strengths": string[], "to_improve": string[] }
  },
  "edits": [
    { "quote": string, "issue": string, "suggestion": string, "focus": "fluency"|"vocabulary"|"grammar"|"pronunciation"|"content" }
  ],
  "next_steps": string[],
  "improved_answer": string
}

PART ${part} QUESTION:
${question}

${answerLabel}
${transcript}

FLUENCY METRICS (computed locally — use as signals, not gospel):
- Duration: ${fluency.durationSec}s
- Words: ${fluency.wordCount}
- Pace: ~${fluency.wordsPerMinute} WPM
- Fillers detected: ${fluency.fillerCount}${
    fluency.speech
      ? ` (measured on the recording: ${
          Object.entries(fluency.speech.fillers)
            .map(([w, n]) => `"${w}" ×${n}`)
            .join(", ") || "none"
        })`
      : " (in the transcript)"
  }
- Avg words/sentence: ${fluency.avgWordsPerSentence}${
    fluency.speech
      ? `
- Silences of 1.2 s+ between words: ${fluency.speech.pauseCount} (2.5 s+: ${fluency.speech.longPauseCount}; longest ${fluency.speech.longestPauseSec}s)
- Delay before the first word: ${fluency.speech.startDelaySec}s
- Words repeated / restarts: ${fluency.speech.repeats}
These hesitation numbers come from the audio timing: weigh them in Fluency & Coherence (frequent long pauses mid-sentence or many fillers keep FC at 5–6; a few natural pauses are fine).`
      : ""
  }`;
}

export function parseSpeakingFeedbackJson(raw: string): SpeakingFeedbackResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("invalid_json");
  }
  const result = speakingFeedbackResponseSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("invalid_shape");
  }
  return finalizeSpeakingFeedback(result.data);
}

function sanitizeCriterion(
  c: SpeakingFeedbackCriterion,
): SpeakingFeedbackCriterion {
  return {
    band: clampIeltsBand(c.band),
    summary: c.summary.trim(),
    strengths: c.strengths.map((s) => s.trim()).filter(Boolean),
    to_improve: c.to_improve.map((s) => s.trim()).filter(Boolean),
  };
}

function finalizeSpeakingFeedback(
  data: z.infer<typeof speakingFeedbackResponseSchema>,
): SpeakingFeedbackResult {
  const criteria = {
    fluency_coherence: sanitizeCriterion(data.criteria.fluency_coherence),
    lexical_resource: sanitizeCriterion(data.criteria.lexical_resource),
    grammatical_range: sanitizeCriterion(data.criteria.grammatical_range),
    pronunciation: sanitizeCriterion(data.criteria.pronunciation),
  };

  return {
    overall_band: speakingOverallBand(criteria),
    criteria,
    edits: data.edits.map((e) => ({
      quote: e.quote.trim(),
      issue: e.issue.trim(),
      suggestion: e.suggestion.trim(),
      focus: e.focus,
    })),
    next_steps: data.next_steps.map((s) => s.trim()).filter(Boolean),
    improved_answer: data.improved_answer.trim(),
  };
}

