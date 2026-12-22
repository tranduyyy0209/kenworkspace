import { z } from "zod";
import { htmlToPlainText } from "@/lib/diary-stats";
import {
  WRITING_TASK1_MIN_WORDS,
  WRITING_TASK2_MIN_WORDS,
} from "@/lib/writing-progress";

export const WRITING_FEEDBACK_MIN_WORDS_TASK1 = 50;
export const WRITING_FEEDBACK_MIN_WORDS_TASK2 = 80;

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

export type WritingFeedbackRequest = z.infer<typeof writingFeedbackRequestSchema>;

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
  summary: z.string(),
  strengths: z.array(z.string()).max(6),
  to_improve: z.array(z.string()).max(8),
});

export type WritingFeedbackCriterion = z.infer<typeof criterionSchema>;

const paragraphFeedbackSchema = z.object({
  label: z.string().max(60),
  original: z.string().max(2000),
  comments: z.object({
    task: z.string().max(600),
    coherence: z.string().max(600),
    grammar: z.string().max(600),
    lexical: z.string().max(600),
  }),
  rewrite: z.string().max(1200),
});

export type WritingParagraphFeedback = z.infer<typeof paragraphFeedbackSchema>;

const structureOutlineStepSchema = z.object({
  section: z.string().max(80),
  guidance: z.string().max(400),
  sample_sentence: z.string().max(300),
});

const structureGuideSchema = z.object({
  task_type: z.string().max(120),
  key_tips: z.array(z.string().max(300)).max(6),
  outline: z.array(structureOutlineStepSchema).max(6),
});

export type WritingStructureGuide = z.infer<typeof structureGuideSchema>;

const vocabularyItemSchema = z.object({
  word: z.string().max(60),
  word_type: z.string().max(30),
  definition: z.string().max(200),
});

export type WritingVocabularyItem = z.infer<typeof vocabularyItemSchema>;

export const writingFeedbackResponseSchema = z.object({
  overall_band: bandSchema.optional(),
  criteria: z.object({
    task_achievement: criterionSchema,
    coherence_cohesion: criterionSchema,
    lexical_resource: criterionSchema,
    grammatical_range: criterionSchema,
  }),
  edits: z
    .array(
      z.object({
        quote: z.string(),
        issue: z.string(),
        suggestion: z.string(),
        focus: z.enum([
          "task",
          "cohesion",
          "vocabulary",
          "grammar",
          "naturalness",
        ]),
      }),
    )
    .max(12),
  next_steps: z.array(z.string()).max(8),
  // May be empty: it is written in its own part, which can fail or time out.
  improved_answer: z.string().max(12_000),
  paragraph_feedback: z.array(paragraphFeedbackSchema).max(6).optional(),
  structure_guide: structureGuideSchema.optional(),
  vocabulary: z.array(vocabularyItemSchema).max(10).optional(),
});

export type WritingFeedbackResult = {
  overall_band: number;
  criteria: {
    task_achievement: WritingFeedbackCriterion;
    coherence_cohesion: WritingFeedbackCriterion;
    lexical_resource: WritingFeedbackCriterion;
    grammatical_range: WritingFeedbackCriterion;
  };
  edits: z.infer<typeof writingFeedbackResponseSchema>["edits"];
  next_steps: string[];
  /** Full improved essay the learner can use while revising. */
  improved_answer: string;
  /** Per-paragraph comments + a rewritten version of that paragraph. */
  paragraph_feedback: WritingParagraphFeedback[];
  /** Task-type tips and a recommended outline, LexiBot-style. */
  structure_guide: WritingStructureGuide | null;
  /** Useful words/phrases for this essay's topic. */
  vocabulary: WritingVocabularyItem[];
};

export function listCriterionBands(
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
export function computeWritingOverallBand(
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

/** Map a TipTap selection to offsets in {@link essayPlainTextFromHtml} space. */
export function essaySelectionPlainOffsets(
  html: string,
  selectedText: string,
  approxStart: number,
): { start: number; end: number } | null {
  const plain = essayPlainTextFromHtml(html);
  const needle = selectedText.replace(/\s+/g, " ").trim();
  if (!needle) return null;
  let idx = plain.indexOf(needle, Math.max(0, approxStart - 40));
  if (idx < 0) idx = plain.indexOf(needle);
  if (idx < 0) return null;
  return { start: idx, end: idx + needle.length };
}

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

export function recommendedWordsForTask(task: 1 | 2): number {
  return task === 1 ? WRITING_TASK1_MIN_WORDS : WRITING_TASK2_MIN_WORDS;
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

  return `You are an experienced IELTS Writing coach helping a learner polish their draft BEFORE a human tutor reviews it.

${taskFocus}

${lang}

BAND ESTIMATES (required — score like a strict examiner, not a comfort coach):
- Assign each criterion INDEPENDENTLY. Read the essay four times, once per criterion.
- Use WHOLE NUMBER bands ONLY: 4, 5, 6, 7, 8, 9. Do NOT use 4.5, 5.5, 6.5 or any decimal — only integers.
- Do NOT give the same band to all four criteria unless the draft is genuinely equal in every dimension (rare).
- If torn between two adjacent bands, choose the LOWER.
- Anchor (Task 2): 5 = addresses task but under-developed, noticeable errors. 6 = generally effective with occasional issues. 7 = good control, few errors, well developed — do not award 7+ unless the draft clearly meets Band 7 descriptors.
- Grammar errors, repetitive vocabulary, vague overview/position, or weak conclusions should LOWER the relevant criterion band.
- Set "overall_band" as the plain average of the four criterion bands (e.g. 5.5 if criteria are 6,5,6,5).

OTHER RULES:
- Do NOT write more than 2 sentences in any single "suggestion" field (short fix only).
- Quote short phrases from the candidate's essay in "quote" (exact substring when possible, max ~120 characters).
- Be specific and constructive; avoid generic praise only.
- Provide 5–10 "edits" when the essay is long enough; fewer if the draft is short.
- "next_steps" = 3–6 actionable bullets for the next revision pass (not "study harder").
- "improved_answer" = ONE complete improved essay (plain text, paragraphs separated by blank lines):
  · Same task and position as the candidate; fix weaknesses from your edits.
  · Task 1: aim ~150–180 words with clear overview, key features, comparisons.
  · Task 2: aim ~260–320 words with clear intro, developed body paragraphs, conclusion.
  · Natural academic English; do not copy their draft verbatim — show a stronger Band 6.5–7.0 version.
- Keep band numbers in JSON fields only — do not repeat scores inside summary text.

PARAGRAPH-BY-PARAGRAPH REVIEW ("paragraph_feedback" — required, like a detailed human tutor report):
- Split the candidate's draft into its actual paragraphs (e.g. Introduction, Overview, Body Paragraph 1, Body Paragraph 2, Conclusion — use whichever labels match what the candidate actually wrote; skip a label if the candidate has no such paragraph).
- For each paragraph, quote the candidate's original text in "original" (verbatim, trimmed).
- Fill "comments.task", "comments.coherence", "comments.grammar", "comments.lexical" — one specific paragraph-level comment per criterion, naming the actual problem (e.g. wrong data, vague topic sentence, missing linker, informal word choice). Do not repeat generic advice across paragraphs.
- "rewrite" = a corrected, natural-sounding rewrite of THAT paragraph only (not the whole essay), fixing every issue you raised.

STRUCTURE & ARGUMENT GUIDE ("structure_guide" — required):
- "task_type": name the report/essay type (e.g. "Report: Line Graph", "Report: Bar Chart", "Essay: Opinion", "Essay: Discussion + Opinion").
- "key_tips": 3 short, task-type-specific tips for writing this kind of response well.
- "outline": 3–5 steps (Introduction, Overview/Thesis, Body Paragraph 1, Body Paragraph 2, Conclusion as applicable), each with "guidance" (what that section should do) and "sample_sentence" (one model topic sentence for THIS specific prompt/topic, not generic).

VOCABULARY ("vocabulary" — required):
- 5–8 topic-relevant words/phrases the candidate could use to raise Lexical Resource (upgrades for words they overused or a notch above what they wrote).
- Each item: "word" (the word/phrase), "word_type" (noun/verb/adjective/phrase/etc.), "definition" (short, plain-English).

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
Re-read the essay and ADJUST ONLY the "band" fields (and overall_band) so they differ where justified. Keep summary, strengths, to_improve, edits, next_steps, and improved_answer unchanged unless a band change requires a tiny wording tweak.
${lang}
Rules: independent criteria, at least 0.5 spread when weaknesses differ by skill, prefer lower band when unsure. Return the full JSON again.`;
}

export function buildWritingFeedbackUserText(
  task: 1 | 2,
  prompt: string,
  essay: string,
): string {
  return `Return JSON in this exact shape (IMPORTANT: criterion band values MUST be whole integers only — 4, 5, 6, 7, 8, or 9 — NO half-bands; overall_band is the plain average so may be 5.5):
{
  "overall_band": number (plain average of criteria, e.g. 5.5),
  "criteria": {
    "task_achievement": { "band": number (whole integer e.g. 6), "summary": string, "strengths": string[], "to_improve": string[] },
    "coherence_cohesion": { "band": number (whole integer e.g. 5), "summary": string, "strengths": string[], "to_improve": string[] },
    "lexical_resource": { "band": number (whole integer e.g. 6), "summary": string, "strengths": string[], "to_improve": string[] },
    "grammatical_range": { "band": number (whole integer e.g. 5), "summary": string, "strengths": string[], "to_improve": string[] }
  },
  "edits": [
    { "quote": string, "issue": string, "suggestion": string, "focus": "task"|"cohesion"|"vocabulary"|"grammar"|"naturalness" }
  ],
  "next_steps": string[],
  "improved_answer": string,
  "paragraph_feedback": [
    {
      "label": string (e.g. "Introduction", "Overview", "Body Paragraph 1"),
      "original": string (candidate's exact paragraph text),
      "comments": { "task": string, "coherence": string, "grammar": string, "lexical": string },
      "rewrite": string (corrected rewrite of this paragraph only)
    }
  ],
  "structure_guide": {
    "task_type": string,
    "key_tips": string[],
    "outline": [
      { "section": string, "guidance": string, "sample_sentence": string }
    ]
  },
  "vocabulary": [
    { "word": string, "word_type": string, "definition": string }
  ]
}

TASK ${task} PROMPT:
${prompt}

CANDIDATE ESSAY (plain text):
${essay}`;
}

export function parseWritingFeedbackJson(raw: string): WritingFeedbackResult {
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
  return finalizeWritingFeedback(result.data);
}

function finalizeWritingFeedback(
  data: z.infer<typeof writingFeedbackResponseSchema>,
): WritingFeedbackResult {
  const criteria = {
    task_achievement: sanitizeCriterion(data.criteria.task_achievement),
    coherence_cohesion: sanitizeCriterion(data.criteria.coherence_cohesion),
    lexical_resource: sanitizeCriterion(data.criteria.lexical_resource),
    grammatical_range: sanitizeCriterion(data.criteria.grammatical_range),
  };

  return {
    overall_band: computeWritingOverallBand(criteria),
    criteria,
    edits: data.edits.map((e) => ({
      quote: e.quote.trim(),
      issue: e.issue.trim(),
      suggestion: e.suggestion.trim(),
      focus: e.focus,
    })),
    next_steps: data.next_steps.map((s) => s.trim()).filter(Boolean),
    improved_answer: data.improved_answer.trim(),
    paragraph_feedback: (data.paragraph_feedback ?? [])
      .map((p) => ({
        label: p.label.trim(),
        original: p.original.trim(),
        comments: {
          task: p.comments.task.trim(),
          coherence: p.comments.coherence.trim(),
          grammar: p.comments.grammar.trim(),
          lexical: p.comments.lexical.trim(),
        },
        rewrite: p.rewrite.trim(),
      }))
      .filter((p) => p.label && p.rewrite),
    structure_guide: data.structure_guide
      ? {
          task_type: data.structure_guide.task_type.trim(),
          key_tips: data.structure_guide.key_tips
            .map((s) => s.trim())
            .filter(Boolean),
          outline: data.structure_guide.outline.map((o) => ({
            section: o.section.trim(),
            guidance: o.guidance.trim(),
            sample_sentence: o.sample_sentence.trim(),
          })),
        }
      : null,
    vocabulary: (data.vocabulary ?? [])
      .map((v) => ({
        word: v.word.trim(),
        word_type: v.word_type.trim(),
        definition: v.definition.trim(),
      }))
      .filter((v) => v.word && v.definition),
  };
}

/** Overall = mean of four criteria, clamped to [0, 9]. */
function sanitizeCriterion(c: WritingFeedbackCriterion): WritingFeedbackCriterion {
  return {
    band: clampIeltsBand(c.band),
    summary: c.summary.trim(),
    strengths: c.strengths.map((s) => s.trim()).filter(Boolean),
    to_improve: c.to_improve.map((s) => s.trim()).filter(Boolean),
  };
}
