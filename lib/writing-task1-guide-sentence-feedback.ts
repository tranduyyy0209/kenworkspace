import { z } from "zod";
import {
  parseTask2GuideSectionFeedback,
  task2GuideSectionFeedbackSchema,
  type Task2GuideSectionFeedback,
} from "@/lib/writing-task2-guide-section-feedback";

const task1GuideImageUrlSchema = z
  .string()
  .max(800_000)
  .refine(
    (v) => v.startsWith("data:image/") || /^https?:\/\//i.test(v),
    { message: "invalid image url" },
  );

export const task1GuideSentenceRequestSchema = z.object({
  action: z.literal("check_task1_sentence"),
  prompt: z.string().min(10).max(8000),
  chartType: z.string().min(1).max(64),
  section: z.string().min(1).max(32),
  sectionLabel: z.string().min(1).max(64),
  sentenceGoal: z.string().min(3).max(500),
  sentenceHint: z.string().max(500).optional(),
  sentenceText: z.string().min(1).max(2000),
  imageUrl: task1GuideImageUrlSchema.nullable().optional(),
  locale: z.enum(["en", "vi"]).optional(),
});

export type Task1GuideSentenceRequest = z.infer<
  typeof task1GuideSentenceRequestSchema
>;

export type Task1GuideSentenceFeedback = Task2GuideSectionFeedback;

export function buildTask1GuideSentenceSystemPrompt(locale: "en" | "vi"): string {
  const lang = locale === "vi" ? "Vietnamese" : "English";
  return `You are an IELTS Writing Task 1 coach for Band 6–7 students.
The student writes ONE sentence at a time for a chart/map/process description.
Respond in JSON only. Use ${lang} for summary/strengths/to_improve.
Be specific to the sentence goal (introduction paraphrase, overview, body detail, etc.).
Do NOT rewrite the whole essay — only judge and lightly improve this single sentence.
Target Band 6–7: accurate data language, clear grammar, appropriate linking for the role of this sentence.`;
}

export function buildTask1GuideSentenceUserPrompt(
  req: Task1GuideSentenceRequest,
): string {
  const hint = req.sentenceHint?.trim()
    ? `\nCoach hint: ${req.sentenceHint}`
    : "";
  return `Chart type: ${req.chartType}
Task prompt:
${req.prompt}

Section: ${req.sectionLabel} (${req.section})
This sentence should: ${req.sentenceGoal}${hint}

Student sentence:
${req.sentenceText.trim()}

Check task achievement for THIS sentence only, plus grammar/vocabulary/cohesion as relevant.
Return JSON:
{
  "acceptable": true/false,
  "summary": "one short sentence",
  "strengths": ["..."],
  "to_improve": ["..."],
  "improved_text": "optional single-sentence revision, similar length"
}`;
}

export function parseTask1GuideSentenceFeedback(
  raw: string,
): Task1GuideSentenceFeedback {
  return parseTask2GuideSectionFeedback(raw);
}

export { task2GuideSectionFeedbackSchema };
