import { z } from "zod";
import { htmlToPlainText } from "@/lib/diary-stats";



const WRITING_FEEDBACK_MIN_WORDS_TASK1 = 50;
const WRITING_FEEDBACK_MIN_WORDS_TASK2 = 80;

export const task1ImageUrlSchema = z
  .string()
  .max(800_000)
  .refine(
    (v) => v.startsWith("data:image/") || /^https?:\/\//i.test(v),
    { message: "invalid image url" },
  );

export const writingFeedbackRequestSchema = z.object({
  task: z.union([z.literal(1), z.literal(2)]),
  prompt: z.string().min(10).max(8000),
  imageUrl: task1ImageUrlSchema.nullable().optional(),
  essayHtml: z.string().max(120_000),
  locale: z.enum(["en", "vi"]).optional(),
});

/** Round to nearest whole number and clamp to [0, 9]. Used for individual criteria only. */
export function clampIeltsBand(raw: number): number {
  return Math.min(9, Math.max(0, Math.round(raw)));
}

/** Format a band score for display. Criteria are whole numbers; overall may be a half-band (e.g. 5.5). */
export function formatIeltsBand(band: number): string {
  const clamped = Math.min(9, Math.max(0, band));
  return `${clamped}`;
}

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
  /** Why this band, in one sentence. Not shown: it makes the model justify the band. */
  summary: z.string().default(""),
});

export type WritingFeedbackCriterion = z.infer<typeof criterionSchema>;

/** Only the mistakes that cost the most: a long list is never read. */
const WRITING_MAX_FIXES = 3;

const fixSchema = z.object({
  /** The learner's whole sentence, word for word. */
  quote: z.string(),
  /** The words in it that are wrong. */
  wrong: z.string().default(""),
  /** The same sentence, corrected. */
  correct: z.string(),
  /** The rule, in one short sentence. */
  why: z.string(),
});

export type WritingFix = z.infer<typeof fixSchema>;

const writingFeedbackResponseSchema = z.object({
  criteria: z.object({
    task_achievement: criterionSchema,
    coherence_cohesion: criterionSchema,
    lexical_resource: criterionSchema,
    grammatical_range: criterionSchema,
  }),
  main_issue: z.string(),
  fixes: z.array(fixSchema),
  // May be empty: it is written in its own part, which can fail or time out.
  improved_answer: z.string().max(12_000),
});

export type WritingFeedbackResult = {
  overall_band: number;
  criteria: {
    task_achievement: WritingFeedbackCriterion;
    coherence_cohesion: WritingFeedbackCriterion;
    lexical_resource: WritingFeedbackCriterion;
    grammatical_range: WritingFeedbackCriterion;
  };
  /** The one thing that holds the band down most. Missing in feedback saved before 2026-12-26. */
  main_issue?: string;
  /** Missing in feedback saved before 2026-12-26, which has `edits`. */
  fixes?: WritingFix[];
  /** The learner's own essay with every mistake corrected (older feedback: a rewritten essay). */
  improved_answer: string;
  /** Old saved feedback only. */
  edits?: { quote: string; issue: string; suggestion: string }[];
};

function listCriterionBands(
  criteria: WritingFeedbackResult["criteria"],
): number[] {
  return [
    criteria.task_achievement.band,
    criteria.coherence_cohesion.band,
    criteria.lexical_resource.band,
    criteria.grammatical_range.band,
  ];
}

/**
 * Official IELTS rounding: an average ending in .25 rounds UP to the next
 * half band, and .75 rounds UP to the next whole band (never down).
 * e.g. 6.25 -> 6.5, 6.75 -> 7.0, 6.0 and 6.5 are left unchanged.
 */
function computeWritingOverallBand(
  criteria: WritingFeedbackResult["criteria"],
): number {
  const bands = listCriterionBands(criteria);
  const avg = bands.reduce((sum, b) => sum + b, 0) / bands.length;
  const rounded = Math.ceil(avg * 2) / 2;
  return Math.min(9, Math.max(0, rounded));
}

/** True when all four criteria share one band (common LLM lazy default ~6.0). */
export function writingBandsLookUniformlyScored(
  criteria: WritingFeedbackResult["criteria"],
): boolean {
  const bands = listCriterionBands(criteria);
  return new Set(bands).size === 1;
}

export function essayPlainTextFromHtml(html: string): string {
  return htmlToPlainText(html);
}

export const WRITING_ESSAY_SEGMENT_IDS = {
  task1: "writing-task1-essay",
  task2: "writing-task2-essay",
} as const;

export function writingFeedbackWordCount(html: string): number {
  const text = essayPlainTextFromHtml(html);
  if (!text) return 0;
  return text.split(/\s+/).filter(Boolean).length;
}

export function minWordsForWritingFeedback(task: 1 | 2): number {
  return task === 1
    ? WRITING_FEEDBACK_MIN_WORDS_TASK1
    : WRITING_FEEDBACK_MIN_WORDS_TASK2;
}

export function buildWritingFeedbackSystemPrompt(
  task: 1 | 2,
  locale: "en" | "vi",
): string {
  const lang =
    locale === "vi"
      ? "Write all feedback in Vietnamese (keep IELTS terms like Task Achievement in English when natural)."
      : "Write all feedback in English.";

  const taskFocus =
    task === 1
      ? `This is IELTS Academic Writing TASK 1 (reporting charts/diagrams/maps/tables).
- Use the task image (when provided) to judge Task Achievement: overview, key trends, comparisons, accurate data selection.
- Flag if the candidate likely misread the visual or omits an overview paragraph.
- Do not invent statistics not supported by the image or prompt.`
      : `This is IELTS Academic Writing TASK 2 (essay).
- Judge Task Response: address all parts of the question, clear position, relevant ideas, enough development.
- Penalise memorised generic templates with weak relevance.`;

  return `You are a strict IELTS Writing examiner. The learner reads very little feedback, so give only what raises the band most. Never give generic advice ("use more precise language", "improve cohesion").

${taskFocus}

${lang} The learner's sentences and their corrections stay in English.

BANDS ("criteria"):
- Assign each criterion INDEPENDENTLY. Read the essay four times, once per criterion.
- Use WHOLE NUMBER bands ONLY (4, 5, 6, 7, 8, 9), no decimals.
- Do NOT give the same band to all four criteria unless the draft is genuinely equal in every dimension (rare).
- If torn between two adjacent bands, choose the LOWER.
- 5 = addresses the task but under-developed, noticeable errors. 6 = generally effective with occasional issues. 7 = good control, few errors, well developed.
- "summary": the reason for the band, one sentence naming something in this essay.

MISTAKES ("scan", "main_issue", "fixes"):
- "scan" comes first: go through the essay sentence by sentence and list every real mistake: its kind, how many times that kind occurs in the essay, and "cost" (3 = a reader misunderstands, or the tense / data / sentence structure is wrong; 2 = a clear grammar or word-choice error; 1 = spelling, punctuation, style). Always check these:
  · Tense: does it fit what is described? ${
    task === 1
      ? "A plan or a future map / year needs the future (\"will be built\", \"is planned to be\"); \"has been built\", \"was located\" or \"is built\" are wrong for it. A past year needs the past."
      : "General truths need the present."
  }
  · Is every sentence complete (no missing noun, verb or full stop)? Subject-verb agreement, articles, prepositions.
  · Task: ${
    task === 1
      ? "wrong or missing key features compared with the visual, no overview. You read values off a chart only roughly: a number is a mistake only when it is printed on the visual and differs, or is off by more than 15%. Never correct 26 to 25."
      : "a part of the question not answered, unclear position, a claim with no support."
  }
- "fixes": at most ${WRITING_MAX_FIXES}, chosen from "scan": highest cost first, then the kind that occurs most. Cost 1 only when nothing else is left. Each one is a DIFFERENT kind of mistake; for a kind that is repeated, take the clearest sentence and say in "why" that it happens again.
  · "quote": the learner's sentence, copied EXACTLY, character for character, from its first word to its full stop. One sentence only, never just a piece of it.
  · "wrong": the exact words inside "quote" that are wrong, as few as possible.
  · "correct": that sentence with the mistake fixed, changing as little as possible.
  · "why": the rule in at most 20 words. Never write the corrected words here (bad: "use 'some of them'"): the learner tries first.
  · Only sentences that are truly wrong. If a careful native speaker could write it, it is not a mistake: leave it out. Fewer than ${WRITING_MAX_FIXES} is fine.
- "main_issue": at most 25 words, about the first fix: name the mistake with the learner's own words as the example, and what to do instead. Bad: "Frequent grammatical errors reduce clarity". Good: "You describe the 2030 plan as finished (\"was added\"): use the future for anything planned."

CORRECTED ESSAY ("improved_answer"):
- The learner's OWN essay with every mistake corrected: same ideas, order and paragraphs (blank line between them), their wording wherever it is right. Copy each sentence and change only the wrong words; do not merge, reorder or upgrade sentences. Not a new model answer. Use the tense rule above.

Four criteria:
1. task_achievement — Task 1: Task Achievement; Task 2: Task Response
2. coherence_cohesion
3. lexical_resource
4. grammatical_range

Return ONLY valid JSON matching the schema given in the user message.`;
}

export function buildWritingFeedbackRescorePrompt(locale: "en" | "vi"): string {
  const lang =
    locale === "vi"
      ? "Keep comments in Vietnamese."
      : "Keep comments in English.";
  return `You previously scored all four IELTS Writing criteria the same band. That is usually wrong.
Re-read the essay and adjust the bands so they differ where justified; keep each summary true to its band.
${lang}
Rules: independent criteria, prefer the lower band when unsure.`;
}

export function buildWritingFeedbackUserText(
  task: 1 | 2,
  prompt: string,
  essay: string,
): string {
  return `Return JSON in this exact shape (bands are whole integers):
{
  "criteria": {
    "task_achievement": { "summary": string, "band": number },
    "coherence_cohesion": { "summary": string, "band": number },
    "lexical_resource": { "summary": string, "band": number },
    "grammatical_range": { "summary": string, "band": number }
  },
  "scan": [{ "words": string, "kind": string, "times": number, "cost": number }],
  "main_issue": string,
  "fixes": [
    { "quote": string, "wrong": string, "correct": string, "why": string }
  ],
  "improved_answer": string
}

TASK ${task} PROMPT:
${prompt}

CANDIDATE ESSAY (plain text):
${essay}`;
}

/** One spacing and one kind of quote mark, so a sentence can be found in the essay. */
const flat = (t: string) =>
  t.replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();

/** `essay`: the learner's text. A "mistake" that is not in it, or that changes nothing, is dropped. */
export function parseWritingFeedbackJson(raw: string, essay: string): WritingFeedbackResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("invalid_json");
  }
  const result = writingFeedbackResponseSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("invalid_shape");
  }
  const { criteria, main_issue, fixes, improved_answer } = result.data;
  const text = flat(essay);
  return {
    overall_band: computeWritingOverallBand(criteria),
    criteria,
    main_issue: main_issue.trim(),
    fixes: fixes
      .map((f) => {
        const quote = flat(f.quote);
        const wrong = flat(f.wrong);
        return {
          quote,
          wrong: quote.includes(wrong) ? wrong : "",
          correct: f.correct.trim(),
          why: f.why.trim(),
        };
      })
      .filter((f) => f.quote && text.includes(f.quote) && f.correct && flat(f.correct) !== f.quote)
      .slice(0, WRITING_MAX_FIXES),
    improved_answer: improved_answer.trim(),
  };
}
