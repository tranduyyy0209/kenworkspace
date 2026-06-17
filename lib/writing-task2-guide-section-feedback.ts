import { z } from "zod";

export const task2GuideSectionSchema = z.enum([
  "introduction",
  "body1",
  "body2",
  "conclusion",
]);

export const task2GuideActionSchema = z.enum([
  "suggest_ideas",
  "check_section",
  "improve_vocab",
  "improve_grammar",
  "make_natural",
]);

export const task2GuideRequestSchema = z.object({
  action: task2GuideActionSchema,
  prompt: z.string().min(10).max(8000),
  essayType: z.string().min(1).max(64),
  section: task2GuideSectionSchema.optional(),
  sectionText: z.string().max(8000).optional(),
  body1Idea: z.string().max(2000).optional(),
  body2Idea: z.string().max(2000).optional(),
  essayPlan: z
    .object({
      introduction: z.array(z.string()),
      body1: z.array(z.string()),
      body2: z.array(z.string()),
      conclusion: z.array(z.string()),
    })
    .optional(),
  locale: z.enum(["en", "vi"]).optional(),
});

export type Task2GuideRequest = z.infer<typeof task2GuideRequestSchema>;

export const task2GuideSectionFeedbackSchema = z.object({
  acceptable: z.boolean(),
  summary: z.string(),
  strengths: z.array(z.string()).max(4),
  to_improve: z.array(z.string()).max(5),
  improved_text: z.string().optional(),
});

export type Task2GuideSectionFeedback = z.infer<
  typeof task2GuideSectionFeedbackSchema
>;

export const task2GuideIdeasSchema = z.object({
  body1: z.object({
    idea: z.string(),
    reason: z.string(),
    example: z.string(),
  }),
  body2: z.object({
    idea: z.string(),
    reason: z.string(),
    example: z.string(),
  }),
});

export type Task2GuideIdeasSuggestion = z.infer<typeof task2GuideIdeasSchema>;

export function buildTask2GuideSystemPrompt(locale: "en" | "vi"): string {
  const lang = locale === "vi" ? "Vietnamese" : "English";
  return `You are an IELTS Writing Task 2 coach for Band 6 students.
Respond in JSON only. Keep feedback practical and short.
Use ${lang} for summary/strengths/to_improve fields.
Target Band 6: clear structure, simple vocabulary, understandable grammar.
Do NOT write a full essay. Do NOT exceed Band 6 complexity.
For improve actions, return improved_text for the SAME section only (similar length).`;
}

export function buildTask2GuideUserPrompt(
  req: Task2GuideRequest,
): string {
  const base = `Essay type: ${req.essayType}\nPrompt:\n${req.prompt}\n`;

  if (req.action === "suggest_ideas") {
    return `${base}
Suggest Band 6 ideas for Body 1 and Body 2.
Return JSON:
{
  "body1": { "idea": "...", "reason": "...", "example": "..." },
  "body2": { "idea": "...", "reason": "...", "example": "..." }
}`;
  }

  const section = req.section ?? "introduction";
  const text = req.sectionText?.trim() ?? "";
  const plan = req.essayPlan
    ? JSON.stringify(req.essayPlan, null, 2)
    : "none";

  const checks: Record<string, string> = {
    introduction: "Check task response (paraphrase + thesis), grammar, clarity.",
    body1: "Check topic sentence, reason support, example relevance.",
    body2: "Check topic sentence, reason support, example relevance.",
    conclusion: "Check opinion consistency and no new ideas.",
  };

  if (req.action === "check_section") {
    return `${base}
Section: ${section}
Plan:\n${plan}
Student text:\n${text}

${checks[section]}

Return JSON:
{
  "acceptable": true/false,
  "summary": "one sentence",
  "strengths": ["..."],
  "to_improve": ["..."]
}`;
  }

  const actionGuide: Record<string, string> = {
    improve_vocab: "Improve vocabulary slightly (Band 6 level). Keep meaning.",
    improve_grammar: "Fix grammar errors. Keep simple Band 6 style.",
    make_natural: "Make the paragraph sound more natural at Band 6.",
  };

  return `${base}
Section: ${section}
Plan:\n${plan}
Student text:\n${text}

${actionGuide[req.action]}

Return JSON:
{
  "acceptable": true,
  "summary": "brief note",
  "strengths": [],
  "to_improve": [],
  "improved_text": "full improved section text"
}`;
}

export function parseTask2GuideSectionFeedback(raw: string): Task2GuideSectionFeedback {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return task2GuideSectionFeedbackSchema.parse(parsed);
  } catch {
    return {
      acceptable: false,
      summary: "Could not parse feedback. Try again.",
      strengths: [],
      to_improve: [],
    };
  }
}

export function parseTask2GuideIdeas(raw: string): Task2GuideIdeasSuggestion {
  const parsed = JSON.parse(raw) as unknown;
  return task2GuideIdeasSchema.parse(parsed);
}
