import { z } from "zod";
import type { ReadingQuestionBlock } from "@/lib/reading-content";
import type { ReadingAnswer } from "@/lib/reading-data";
import { extractJsonObject } from "@/lib/writing-topic-generate-api";

export const articleReadingQuizRequestSchema = z.object({
  title: z.string().min(1).max(500),
  html: z.string().min(80).max(200_000),
  sourceUrl: z.string().max(2000).optional(),
  locale: z.enum(["en", "vi"]).optional(),
  types: z
    .object({
      tfng: z.boolean().optional(),
      mcq: z.boolean().optional(),
      gap: z.boolean().optional(),
    })
    .optional(),
});

export type ArticleReadingQuizTypes = {
  tfng: boolean;
  mcq: boolean;
  gap: boolean;
};

export type ArticleReadingQuizRequest = z.infer<
  typeof articleReadingQuizRequestSchema
>;

export type ArticleReadingQuiz = {
  blocks: ReadingQuestionBlock[];
  correctAnswers: Record<number, ReadingAnswer>;
  evidenceByQuestion: Record<number, string>;
  questionCount: number;
};

const tfngAnswerSchema = z.enum(["TRUE", "FALSE", "NOT GIVEN"]);
const mcqAnswerSchema = z.string().regex(/^[A-D]$/);

/** IELTS gap-fill: count words in one answer branch (slash alternatives use worst branch). */
export function countGapAnswerWords(answer: string): number {
  const trimmed = answer.trim();
  if (!trimmed) return 0;
  const branches = trimmed.split(/\s*\/\s*/);
  return Math.max(
    ...branches.map((b) => b.split(/\s+/).filter(Boolean).length),
    0,
  );
}

const gapAnswerSchema = z
  .string()
  .min(1)
  .max(24)
  .refine((s) => countGapAnswerWords(s) <= 2, {
    message: "sentenceCompletion answer must be 1–2 words",
  });

const generatedQuestionSchema = z.discriminatedUnion("type", [
  z.object({
    qNum: z.number().int().min(1).max(10),
    type: z.literal("trueFalseNg"),
    text: z.string().min(10).max(260),
    answer: tfngAnswerSchema,
    evidence: z.string().min(6).max(320),
  }),
  z.object({
    qNum: z.number().int().min(1).max(10),
    type: z.literal("multipleChoice"),
    text: z.string().min(10).max(260),
    options: z
      .array(
        z.object({
          letter: z.string().regex(/^[A-D]$/),
          text: z.string().min(1).max(80),
        }),
      )
      .min(4)
      .max(4),
    answer: mcqAnswerSchema,
    evidence: z.string().min(6).max(320),
  }),
  z.object({
    qNum: z.number().int().min(1).max(10),
    type: z.literal("sentenceCompletion"),
    textBefore: z.string().min(3).max(180),
    textAfter: z.string().max(60).optional(),
    answer: gapAnswerSchema,
    evidence: z.string().min(6).max(320),
  }),
]);

const generatedQuizSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(6).max(12),
});

export function resolveArticleReadingQuizTypes(
  types?: Partial<ArticleReadingQuizTypes>,
): ArticleReadingQuizTypes {
  const tfng = types?.tfng !== false;
  const mcq = types?.mcq !== false;
  const gap = types?.gap !== false;
  if (!tfng && !mcq && !gap) {
    return { tfng: true, mcq: true, gap: true };
  }
  return { tfng, mcq, gap };
}

export function articleReadingQuizTypesKey(types: ArticleReadingQuizTypes): string {
  const parts: string[] = [];
  if (types.tfng) parts.push("tfng");
  if (types.mcq) parts.push("mcq");
  if (types.gap) parts.push("gap");
  return parts.join("+") || "all";
}

function normalizeGeneratedQuizPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const questions = (raw as { questions?: unknown[] }).questions;
  if (!Array.isArray(questions)) return raw;

  return {
    questions: questions.map((q) => {
      if (!q || typeof q !== "object") return q;
      const item = { ...(q as Record<string, unknown>) };
      if (typeof item.evidence === "string" && item.evidence.length > 300) {
        item.evidence = item.evidence.slice(0, 300).trim();
      }
      if (typeof item.text === "string" && item.text.length > 300) {
        item.text = item.text.slice(0, 300).trim();
      }
      if (typeof item.textBefore === "string" && item.textBefore.length > 200) {
        item.textBefore = item.textBefore.slice(0, 200).trim();
      }
      if (Array.isArray(item.options)) {
        item.options = item.options.map((opt) => {
          if (!opt || typeof opt !== "object") return opt;
          const o = { ...(opt as Record<string, unknown>) };
          if (typeof o.text === "string" && o.text.length > 100) {
            o.text = o.text.slice(0, 100).trim();
          }
          return o;
        });
      }
      return item;
    }),
  };
}

export function htmlToArticleParagraphs(html: string): string[] {
  const raw = html.trim();
  if (!raw) return [];

  const withBreaks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/h[1-6]>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"');

  return withBreaks
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length > 40);
}

export function buildArticlePassageText(paragraphs: string[], maxWords = 800): string {
  const parts: string[] = [];
  let words = 0;
  for (const p of paragraphs) {
    const wc = p.split(/\s+/).filter(Boolean).length;
    if (words + wc > maxWords && parts.length > 0) break;
    parts.push(p);
    words += wc;
  }
  return parts.join("\n\n");
}

export function buildArticleReadingQuizSystemPrompt(): string {
  return `You create IELTS Academic Reading practice questions from news articles.
Respond in JSON only. All questions and options must be in English.
Questions must be answerable ONLY from the passage text provided — no outside knowledge.`;
}

export function buildArticleReadingQuizUserPrompt(
  title: string,
  passage: string,
  locale: "en" | "vi",
  types: ArticleReadingQuizTypes = {
    tfng: true,
    mcq: true,
    gap: true,
  },
): string {
  const langNote =
    locale === "vi"
      ? "The learner may read UI in Vietnamese; still write all questions in English."
      : "";

  const enabled = resolveArticleReadingQuizTypes(types);
  const onlyGap = enabled.gap && !enabled.tfng && !enabled.mcq;
  const onlyTfng = enabled.tfng && !enabled.mcq && !enabled.gap;
  const onlyMcq = enabled.mcq && !enabled.tfng && !enabled.gap;

  let countsBlock: string;
  let totalQuestions: number;
  if (onlyGap) {
    totalQuestions = 8;
    countsBlock = `- qNum 1–${totalQuestions}: sentenceCompletion only (answer NO MORE THAN TWO WORDS from passage)`;
  } else if (onlyTfng) {
    totalQuestions = 8;
    countsBlock = `- qNum 1–${totalQuestions}: trueFalseNg (mix TRUE, FALSE, NOT GIVEN — at least one NOT GIVEN)`;
  } else if (onlyMcq) {
    totalQuestions = 8;
    countsBlock = `- qNum 1–${totalQuestions}: multipleChoice (4 options A–D each; one correct)`;
  } else {
    totalQuestions = 10;
    const parts: string[] = [];
    if (enabled.tfng) {
      parts.push("- qNum 1–5: trueFalseNg (mix TRUE, FALSE, NOT GIVEN — at least one NOT GIVEN)");
    }
    if (enabled.mcq) {
      parts.push("- qNum 6–8: multipleChoice (4 options A–D each; one correct)");
    }
    if (enabled.gap) {
      parts.push("- qNum 9–10: sentenceCompletion (answer NO MORE THAN TWO WORDS from passage)");
    }
    countsBlock = parts.join("\n");
  }

  const exampleTypes: string[] = [];
  if (enabled.tfng) {
    exampleTypes.push(
      '{ "qNum": 1, "type": "trueFalseNg", "text": "...", "answer": "TRUE", "evidence": "short exact quote from passage" }',
    );
  }
  if (enabled.mcq) {
    exampleTypes.push(
      '{ "qNum": 2, "type": "multipleChoice", "text": "...", "options": [{"letter":"A","text":"..."}, ...4 options], "answer": "B", "evidence": "..." }',
    );
  }
  if (enabled.gap) {
    exampleTypes.push(
      '{ "qNum": 3, "type": "sentenceCompletion", "textBefore": "The researchers found that ", "textAfter": " was the main factor.", "answer": "player safety", "evidence": "..." }',
    );
  }

  return `Article title: ${title}
${langNote}

--- Passage ---
${passage}
--- End passage ---

Create exactly ${totalQuestions} IELTS-style reading questions based ONLY on this passage.

Return JSON:
{
  "questions": [
    ${exampleTypes.join(",\n    ")}
  ]
}

Counts (strict):
${countsBlock}

Rules:
- Paraphrase statements for T/F/NG — do not copy whole sentences verbatim as the question stem.
- NOT GIVEN means the passage neither confirms nor contradicts the statement.
- MCQ distractors must be plausible but clearly wrong from the passage.
- Sentence completion answers must appear in the passage (exact words, max 2 words).
- NEVER use 3+ word answers (wrong: "health and safety", "a lot of time"). Use 1–2 words only (right: "player safety", "hydration breaks", "48 teams").
- Count "and", numbers, and hyphenated compounds as words; max TWO words total per answer.
- evidence: a short phrase (8–25 words) copied from the passage that supports the answer. Keep each evidence under 25 words.
- qNum must be unique integers 1–${totalQuestions}.`;
}

function groupQuestionsToBlocks(
  questions: z.infer<typeof generatedQuestionSchema>[],
): ReadingQuestionBlock[] {
  const tfng = questions.filter((q) => q.type === "trueFalseNg");
  const mcq = questions.filter((q) => q.type === "multipleChoice");
  const gap = questions.filter((q) => q.type === "sentenceCompletion");

  const blocks: ReadingQuestionBlock[] = [];

  if (tfng.length) {
    blocks.push({
      type: "trueFalseNg",
      instruction:
        "Do the following statements agree with the information in the passage?",
      questions: tfng.map((q) => ({ qNum: q.qNum, text: q.text })),
    });
  }

  if (mcq.length) {
    blocks.push({
      type: "multipleChoice",
      instruction: "Choose the correct letter, A, B, C or D.",
      questions: mcq.map((q) => ({
        qNum: q.qNum,
        text: q.text,
        options: q.options,
      })),
    });
  }

  if (gap.length) {
    blocks.push({
      type: "sentenceCompletion",
      instruction: "Complete the sentences below.",
      instructionSub:
        "Choose NO MORE THAN TWO WORDS from the passage for each answer.",
      items: gap.map((q) => ({
        qNum: q.qNum,
        textBefore: q.textBefore,
        textAfter: q.textAfter,
      })),
    });
  }

  return blocks;
}

export function parseArticleReadingQuizResponse(
  raw: string,
): ArticleReadingQuiz | null {
  try {
    const jsonText = extractJsonObject(raw) ?? raw;
    const normalized = normalizeGeneratedQuizPayload(JSON.parse(jsonText));
    const parsed = generatedQuizSchema.parse(normalized);

    const sorted = [...parsed.questions].sort((a, b) => a.qNum - b.qNum);
    const qNums = new Set(sorted.map((q) => q.qNum));
    if (qNums.size !== sorted.length) return null;

    const correctAnswers: Record<number, ReadingAnswer> = {};
    const evidenceByQuestion: Record<number, string> = {};

    for (const q of sorted) {
      evidenceByQuestion[q.qNum] = q.evidence.trim();
      if (q.type === "trueFalseNg") {
        correctAnswers[q.qNum] = q.answer;
      } else if (q.type === "multipleChoice") {
        correctAnswers[q.qNum] = q.answer.toUpperCase();
      } else {
        correctAnswers[q.qNum] = q.answer.trim();
      }
    }

    const blocks = groupQuestionsToBlocks(sorted);
    if (!blocks.length) return null;

    return {
      blocks,
      correctAnswers,
      evidenceByQuestion,
      questionCount: sorted.length,
    };
  } catch {
    return null;
  }
}

export function maxTokensForArticleReadingQuiz(
  types?: ArticleReadingQuizTypes,
): number {
  const enabled = resolveArticleReadingQuizTypes(types);
  const onlyOne =
    [enabled.tfng, enabled.mcq, enabled.gap].filter(Boolean).length === 1;
  return onlyOne ? 1400 : 2000;
}
