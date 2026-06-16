import { z } from "zod";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";

export const speakingTopicGenerateActionSchema = z.enum(["questions", "vocab"]);

export const speakingTopicGenerateRequestSchema = z.object({
  action: speakingTopicGenerateActionSchema,
  topicName: z.string().min(1).max(200),
  locale: z.enum(["en", "vi"]).optional(),
  existingVocab: z.array(z.string().max(120)).max(80).optional(),
});

export type SpeakingTopicGenerateRequest = z.infer<
  typeof speakingTopicGenerateRequestSchema
>;

export type GeneratedTopicQuestion = {
  part: SpeakingPart;
  text: string;
};

export type GeneratedTopicVocabItem = {
  word: string;
  explanation?: string;
  example?: string;
};

const generatedQuestionSchema = z.object({
  part: z.enum(["1", "2", "3"]),
  text: z.string().min(4).max(4000),
});

const generatedVocabSchema = z.object({
  word: z.string().min(2).max(120),
  explanation: z.string().max(300).optional(),
  example: z.string().max(400).optional(),
});

export function buildTopicGenerateSystemPrompt(): string {
  return `You are an IELTS Speaking content writer for Band 6–6.5 learners.
Respond in JSON only. Questions and vocabulary must be in natural English.
Match authentic IELTS Speaking style — clear, conversational, exam-realistic.`;
}

export function buildTopicQuestionsPrompt(
  topicName: string,
  locale: "en" | "vi",
): string {
  const langNote =
    locale === "vi"
      ? "Topic name may be Vietnamese — still write all questions in English."
      : "";

  return `Topic deck: "${topicName}"
${langNote}

Generate IELTS Speaking practice questions for this topic.

Return JSON:
{
  "questions": [
    { "part": "1", "text": "..." },
    { "part": "2", "text": "..." },
    { "part": "3", "text": "..." }
  ]
}

Counts (strict):
- Part 1: 6 questions — short personal interview style (one sentence each).
- Part 2: 3 cue cards — each a full cue card string.
- Part 3: 5 abstract discussion questions — one sentence each.

Part 2 format (each text field):
Line 1: Describe / Talk about … (main prompt)
Blank line
"You should say:"
Then 3–4 bullet lines starting with "· " covering who/what/when/where/why/how as appropriate.

Rules:
- Every question must clearly relate to "${topicName}".
- Part 1: everyday personal angle (habits, preferences, experience).
- Part 2: varied angles (person, place, event, object, activity).
- Part 3: society, comparison, future, reasons — not yes/no only.
- Do NOT duplicate or near-duplicate questions.
- No numbering prefix on Part 1/3 questions.`;
}

export function buildTopicVocabPrompt(
  topicName: string,
  locale: "en" | "vi",
  existingVocab: string[] = [],
): string {
  const avoid =
    existingVocab.length > 0
      ? `\nAvoid these (already in deck): ${existingVocab.slice(0, 40).join(", ")}`
      : "";
  const langNote =
    locale === "vi"
      ? "Learner UI may be Vietnamese — vocabulary entries stay in English; explanations can be short English glosses."
      : "";

  return `Topic: "${topicName}"
${langNote}${avoid}

Generate Band 6.5 speaking vocabulary for this IELTS topic.

Return JSON:
{
  "items": [
    {
      "word": "stay in shape",
      "explanation": "keep physically fit",
      "example": "I try to stay in shape by jogging twice a week."
    }
  ]
}

Rules:
- 14–18 items.
- PRIORITISE multi-word chunks: collocations, phrasal verbs, fixed phrases, spoken chunks (2–5 words).
- At least 70% must be phrases/collocations — NOT single high-level words like "healthcare" alone.
- Good: "lead a sedentary lifestyle", "work out regularly", "recover from an illness", "mental well-being", "cut down on sugar", "feel under the weather".
- Bad: listing isolated nouns only ("hospital", "doctor", "medicine") without phrases.
- "word" field = the phrase learners should use while speaking.
- "explanation" = short meaning (optional but helpful).
- "example" = one short spoken sentence using the phrase in this topic context.
- Useful for Part 1–3 on "${topicName}" — mix opinions, descriptions, and abstract discussion language.`;
}

export function parseGeneratedQuestions(raw: string): GeneratedTopicQuestion[] | null {
  try {
    const parsed = z
      .object({
        questions: z.array(generatedQuestionSchema).min(1).max(30),
      })
      .parse(JSON.parse(raw));

    const seen = new Set<string>();
    const out: GeneratedTopicQuestion[] = [];
    for (const q of parsed.questions) {
      const text = q.text.trim();
      const key = `${q.part}:${text.toLowerCase()}`;
      if (!text || seen.has(key)) continue;
      seen.add(key);
      out.push({ part: q.part, text });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export function parseGeneratedVocab(raw: string): GeneratedTopicVocabItem[] | null {
  try {
    const parsed = z
      .object({
        items: z.array(generatedVocabSchema).min(1).max(30),
      })
      .parse(JSON.parse(raw));

    const seen = new Set<string>();
    const out: GeneratedTopicVocabItem[] = [];
    for (const item of parsed.items) {
      const word = item.word.trim();
      const key = word.toLowerCase();
      if (!word || seen.has(key)) continue;
      seen.add(key);
      out.push({
        word,
        explanation: item.explanation?.trim() || undefined,
        example: item.example?.trim() || undefined,
      });
    }
    return out.length ? out : null;
  } catch {
    return null;
  }
}

export function maxTokensForTopicGenerate(
  action: z.infer<typeof speakingTopicGenerateActionSchema>,
): number {
  return action === "questions" ? 3200 : 2200;
}
