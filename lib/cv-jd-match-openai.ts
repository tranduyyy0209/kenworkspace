import OpenAI from "openai";
import { z } from "zod";

const resultSchema = z.object({
  matchPercentage: z.number().min(0).max(100),
  summary: z.string().min(1),
  strengths: z.array(z.string()).default([]),
  gaps: z.array(z.string()).default([]),
  suggestions: z.array(z.string()).default([]),
});

export type CvJdMatchResult = z.infer<typeof resultSchema>;

const rewriteSchema = z.object({
  rewrittenCv: z.string().min(1),
  notes: z.array(z.string()).default([]),
});

export type CvRewriteResult = z.infer<typeof rewriteSchema>;

/** Compares a CV against a job description and returns a match score + improvement suggestions. */
export async function matchCvToJdWithOpenAI(
  openai: OpenAI,
  cvText: string,
  jdText: string,
): Promise<CvJdMatchResult> {
  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    input: [
      {
        role: "system",
        content:
          "You are an experienced career coach and technical recruiter. Compare a candidate's CV against a job description (JD) and assess fit. Be specific, honest, and actionable:\n" +
          "- strengths: list ONLY real, JD-relevant strengths. If the CV is a weak fit and there are few genuine strengths, keep this list short or even empty — never pad it with generic filler (e.g. 'graduated university') unless that exact requirement is explicitly stated in the JD.\n" +
          "- gaps: cite exact skills, tools, keywords, or requirements from the JD that are missing or under-emphasized in the CV.\n" +
          "- suggestions: write direct statements grounded in what the CV actually does or does not contain. Never use conditional hedging like 'if you have experience with X, add it' or 'if not, mention willingness to learn' — instead state the concrete action based on the CV's actual content, e.g. 'This CV has no customer-facing experience; reframe the teaching/tutoring bullets to highlight direct communication and complaint-handling skills' rather than 'if you have customer service experience, add it'.\n" +
          "- Do not invent experience the candidate doesn't have.\n" +
          "- Write natural, grammatically correct Vietnamese with no typos or missing words.",
      },
      {
        role: "user",
        content: `--- CV ---\n${cvText}\n\n--- JOB DESCRIPTION ---\n${jdText}\n\nReturn valid JSON: { "matchPercentage": 0-100 (overall fit score), "summary": "1-3 sentence verdict", "strengths": ["points where the CV already matches the JD well"], "gaps": ["skills/keywords/requirements from the JD missing or weak in the CV"], "suggestions": ["concrete, actionable edits to improve the CV for this JD"] }. Max 8 items per list.`,
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "cv_jd_match",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            matchPercentage: { type: "number" },
            summary: { type: "string" },
            strengths: { type: "array", items: { type: "string" } },
            gaps: { type: "array", items: { type: "string" } },
            suggestions: { type: "array", items: { type: "string" } },
          },
          required: ["matchPercentage", "summary", "strengths", "gaps", "suggestions"],
        },
      },
    },
  });
  const raw = response.output_text;
  const json = JSON.parse(raw);
  const parsed = resultSchema.parse(json);
  return {
    ...parsed,
    matchPercentage: Math.round(parsed.matchPercentage),
  };
}

/** Rewrites a CV to better target a JD — truthful edits only, ready to copy-paste. */
export async function rewriteCvForJdWithOpenAI(
  openai: OpenAI,
  cvText: string,
  jdText: string,
): Promise<CvRewriteResult> {
  const response = await openai.responses.create({
    model: process.env.OPENAI_MODEL || "gpt-4.1-mini",
    input: [
      {
        role: "system",
        content:
          "You are an expert resume writer. Rewrite the candidate's CV to better target the given job description, while staying strictly truthful: never invent companies, job titles, dates, degrees, certifications, or skills the candidate doesn't have. You may: add a short professional summary at the top tailored to the JD, reorder sections/bullets to foreground JD-relevant experience, rephrase bullets using accurate JD terminology, quantify achievements already present in the original CV, and tighten wording. If the CV has little genuine overlap with the JD, be honest about the transferable-skills angle in the summary rather than fabricating alignment — do not oversell.\n" +
          "STRICT rule: never add ANY bullet, skill, qualification, or availability claim (e.g. shift availability, certifications, tools, soft skills) to the rewritten CV unless it is evidenced by content already in the original CV — even when the JD explicitly asks for it. If a JD requirement is simply absent from the candidate's background, leave it out of the rewrite entirely; do not fabricate it just to look like a better match.\n" +
          "Output the full rewritten CV as clean plain text with clear section headers and line breaks, ready to copy-paste as-is. Write the rewritten CV itself in the SAME language as the original CV text. The 'notes' list (explaining what you changed and why) must be written in Vietnamese, max 6 short items.",
      },
      {
        role: "user",
        content: `--- ORIGINAL CV ---\n${cvText}\n\n--- TARGET JOB DESCRIPTION ---\n${jdText}\n\nReturn valid JSON: { "rewrittenCv": "full rewritten CV as plain text", "notes": ["short bullet explaining a change made and why"] }.`,
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "cv_rewrite",
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            rewrittenCv: { type: "string" },
            notes: { type: "array", items: { type: "string" } },
          },
          required: ["rewrittenCv", "notes"],
        },
      },
    },
  });
  const raw = response.output_text;
  const json = JSON.parse(raw);
  return rewriteSchema.parse(json);
}
