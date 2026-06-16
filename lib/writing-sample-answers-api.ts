import { z } from "zod";
import {
  defaultWritingSampleTags,
  isWritingSampleBand65Quality,
  minWritingSampleWords,
  TASK1_SEGMENT_ORDER,
  TASK2_SEGMENT_ORDER,
  type Task1SegmentType,
  type Task2SegmentType,
  type WritingSampleAnswer,
  type WritingSampleSegment,
  type WritingSampleSegmentType,
  type WritingTask,
} from "@/lib/writing-sample-answers";

export const writingSampleAnswersActionSchema = z.enum([
  "generate_batch",
  "generate_one",
]);

export const writingSampleAnswersRequestSchema = z.object({
  action: writingSampleAnswersActionSchema,
  task: z.union([z.literal(1), z.literal(2)]),
  promptText: z.string().min(1).max(4000),
  locale: z.enum(["en", "vi"]).optional(),
  existingTags: z.array(z.string().max(80)).max(20).optional(),
  tag: z.string().min(1).max(80).optional(),
});

export type WritingSampleAnswersRequest = z.infer<
  typeof writingSampleAnswersRequestSchema
>;

const task1SegmentSchema = z.enum([
  "introduction",
  "overview",
  "detail_1",
  "detail_2",
]);
const task2SegmentSchema = z.enum([
  "introduction",
  "body_1",
  "body_2",
  "conclusion",
]);

function segmentLimits(task: WritingTask) {
  if (task === 1) {
    return { minSegments: 4, maxSegments: 4, maxSegmentChars: 1200 };
  }
  return { minSegments: 4, maxSegments: 4, maxSegmentChars: 1500 };
}

function buildSampleSchema(task: WritingTask) {
  const limits = segmentLimits(task);
  const typeSchema = task === 1 ? task1SegmentSchema : task2SegmentSchema;
  return z.object({
    tag: z.string().min(1).max(80),
    segments: z
      .array(
        z.object({
          type: typeSchema,
          text: z.string().min(1).max(limits.maxSegmentChars),
        }),
      )
      .min(limits.minSegments)
      .max(limits.maxSegments),
  });
}

function band65QualityRules(task: WritingTask): string {
  return `BAND 6.5 TARGET (not Band 5):
- Lexis: topic collocations, academic chunks (a significant proportion, in contrast, it is evident that).
- Grammar: varied sentence structures — relative clauses, subordination, comparisons.
- ${task === 1 ? "Task 1: 150–180 words — clear overview + selected key features with comparisons." : "Task 2: 260–320 words — clear thesis + developed body paragraphs + conclusion."}
- BAN Band-5 patterns: choppy one-sentence paragraphs, bare lists without overview, "In this essay I will discuss" only, under word count.`;
}

function academicWritingRules(task: WritingTask): string {
  return `ACADEMIC WRITING TONE (critical — NOT spoken English):
- Write how a Band 6.5 candidate writes in the exam — formal but natural academic English.
- ${
    task === 1
      ? "Task 1 has 4 segments for coaching — each segment must contain 2–3 linked sentences with data comparisons."
      : "Each body segment = a full paragraph with topic sentence + support + example."
  }
- Link ideas: however, whereas, while, in contrast, similarly, as a result, because, which means.
- Use comparisons for Task 1: higher than, the largest proportion, followed by, compared with.
- Vary sentence openings — do not start every sentence with "The".`;
}

export function buildWritingSampleAnswersSystemPrompt(task: WritingTask): string {
  const lengthNote =
    task === 1
      ? "Task 1 answers MUST be 150–180 words, using exactly 4 segments: introduction → overview → detail_1 → detail_2."
      : "Task 2 answers MUST be 260–320 words, using exactly 4 segments: introduction → body_1 → body_2 → conclusion.";
  return `You write IELTS Academic Writing sample answers for Band 6.5 learners.
Respond in JSON only. Answers must be in academic English (not spoken, not translated).
${lengthNote}
Each sample uses a different angle (tag). Split each answer into labeled segments for structure coaching.
Do NOT write short placeholder answers — meet the word-count targets.

${band65QualityRules(task)}

${academicWritingRules(task)}`;
}

function taskGuidance(task: WritingTask): string {
  if (task === 1) {
    return `Task 1: ~150–180 words total. Band 6.5 academic report style.
Use EXACTLY 4 segments in this order (type must match):
1. introduction — Paraphrase the task (25+ words). No data yet.
2. overview — Main trends/features (30+ words). MUST summarise without listing every number.
3. detail_1 — First key comparison or trend (40+ words). Include specific figures if prompt implies data.
4. detail_2 — Second key comparison or trend (40+ words). Use whereas/while/compared to.`;
  }
  return `Task 2: ~260–320 words total. Band 6.5 essay style.
Use EXACTLY 4 segments in this order (type must match):
1. introduction — Paraphrase question + clear thesis (40+ words).
2. body_1 — First main reason/argument (70+ words). Topic sentence + explanation + example.
3. body_2 — Second main reason/argument (70+ words). Develop with contrast or extension.
4. conclusion — Summarise position (35+ words). No new ideas.`;
}

function task1JsonExample(): string {
  return `{
      "tag": "Trend-focused",
      "segments": [
        { "type": "introduction", "text": "The line graph illustrates how the consumption of three types of fast food changed in a European country over a twenty-five-year period from 1985 to 2010." },
        { "type": "overview", "text": "Overall, fish and chips remained the most popular choice for most of the period, whereas pizza experienced the most dramatic growth and eventually overtook the other two categories by the end." },
        { "type": "detail_1", "text": "In 1985, fish and chips accounted for roughly 300 grams per person per week, which was nearly double the figure for pizza. Over the following decade, however, pizza consumption rose steadily, reaching approximately 200 grams by 1995, while fish and chips declined slightly." },
        { "type": "detail_2", "text": "By 2010, pizza had become the leading option at around 350 grams, compared with just under 250 grams for fish and chips and about 100 grams for hamburgers, which showed the least change throughout the period." }
      ]
    }`;
}

function task2JsonExample(): string {
  return `{
      "tag": "Balanced view",
      "segments": [
        { "type": "introduction", "text": "It is sometimes argued that governments should invest more in public transport than in building new roads. While road expansion can reduce congestion in the short term, I believe that improving buses and trains is a more sustainable solution for most cities." },
        { "type": "body_1", "text": "One reason for prioritising public transport is that it can move far more people using less space, which is essential in densely populated urban areas. For example, a single metro line can carry thousands of passengers per hour, whereas the same number of people in private cars would create severe traffic and pollution. As a result, cities that expand rail networks often see measurable improvements in air quality." },
        { "type": "body_2", "text": "Admittedly, new roads can benefit regions where public transport is limited, especially for freight and emergency services. However, road projects frequently encourage car dependency, which means congestion returns within a few years. In contrast, reliable buses and trains give residents a practical alternative, which can reduce the need for constant road widening." },
        { "type": "conclusion", "text": "In conclusion, although roads remain necessary in some contexts, governments should generally allocate more funding to public transport because it addresses congestion and environmental damage more effectively in the long run." }
      ]
    }`;
}

export function buildWritingSampleAnswersBatchPrompt(
  req: WritingSampleAnswersRequest,
): string {
  const task = req.task as WritingTask;
  const tags = defaultWritingSampleTags(task);
  const minWords = minWritingSampleWords(task);
  const example = task === 1 ? task1JsonExample() : task2JsonExample();

  return `${taskGuidance(task)}

Writing prompt:
${req.promptText}

Create exactly 5 sample answers. Use these tags (one per sample, in order):
${tags.map((t, i) => `${i + 1}. ${t}`).join("\n")}

Return JSON:
{
  "samples": [
    ${example}
  ]
}

Rules:
- Each sample must be at least ${minWords} words when segments are joined.
- Exactly 4 segments in the order specified above.
- Every sample must pass Band 6.5 quality — overview/thesis, comparisons, subordination.
- Tags must match the list above (English).
- Vary angles and sentence patterns across the 5 samples.`;
}

export function buildWritingSampleAnswersOnePrompt(
  req: WritingSampleAnswersRequest,
): string {
  const task = req.task as WritingTask;
  const avoid = req.existingTags?.length
    ? `\nAvoid these tags/angles (already shown): ${req.existingTags.join(", ")}`
    : "";
  const tagLine = req.tag
    ? `\nUse this exact tag: "${req.tag}"`
    : "\nCreate a fresh tag (2–4 words, English).";
  const minWords = minWritingSampleWords(task);
  const inner = task === 1 ? task1JsonExample() : task2JsonExample();

  return `${taskGuidance(task)}

Writing prompt:
${req.promptText}
${avoid}
${tagLine}

Create ONE sample (min ${minWords} words).
Use academic collocations, comparisons, and subordination — avoid Band-5 choppy lists.

Return JSON:
{
  "sample": ${inner}
}`;
}

function orderTask1Segments(
  segments: WritingSampleSegment[],
): WritingSampleSegment[] {
  const byType = new Map(segments.map((s) => [s.type, s]));
  return TASK1_SEGMENT_ORDER.map((type) => {
    const hit = byType.get(type);
    return hit ?? { type, text: "" };
  }).filter((s) => s.text.trim().length > 0);
}

function orderTask2Segments(
  segments: WritingSampleSegment[],
): WritingSampleSegment[] {
  const byType = new Map(segments.map((s) => [s.type, s]));
  return TASK2_SEGMENT_ORDER.map((type) => {
    const hit = byType.get(type);
    return hit ?? { type, text: "" };
  }).filter((s) => s.text.trim().length > 0);
}

function toWritingSampleAnswer(
  raw: z.infer<ReturnType<typeof buildSampleSchema>>,
  index: number,
  task: WritingTask,
): WritingSampleAnswer {
  let segments: WritingSampleSegment[] = raw.segments.map((s) => ({
    type: s.type as WritingSampleSegmentType,
    text: s.text.trim(),
  }));

  segments =
    task === 1 ? orderTask1Segments(segments) : orderTask2Segments(segments);

  return {
    id: `sample-${Date.now()}-${index}`,
    tag: raw.tag.trim(),
    segments,
  };
}

export function parseWritingSampleAnswersBatch(
  raw: string,
  task: WritingTask,
): WritingSampleAnswer[] | null {
  try {
    const sampleSchema = buildSampleSchema(task);
    const parsed = z
      .object({ samples: z.array(sampleSchema).min(1).max(8) })
      .parse(JSON.parse(raw));
    return parsed.samples.map((s, i) => toWritingSampleAnswer(s, i, task));
  } catch {
    return null;
  }
}

export function parseWritingSampleAnswerOne(
  raw: string,
  task: WritingTask,
): WritingSampleAnswer | null {
  try {
    const sampleSchema = buildSampleSchema(task);
    const parsed = z.object({ sample: sampleSchema }).parse(JSON.parse(raw));
    return toWritingSampleAnswer(parsed.sample, 0, task);
  } catch {
    return null;
  }
}

export function filterWritingSamplesByMinWords(
  samples: WritingSampleAnswer[],
  task: WritingTask,
): WritingSampleAnswer[] {
  return samples.filter((s) => isWritingSampleBand65Quality(s, task));
}

export function writingBand65RetryNote(task: WritingTask): string {
  if (task === 1) {
    return "Previous answers were too short or lacked overview. Each Task 1 sample MUST be 150+ words with a clear overview segment and comparisons in detail segments. Rewrite all 5.";
  }
  return "Previous answers sounded Band 5. Each Task 2 sample needs 260+ words, clear thesis in introduction, developed body paragraphs, and conclusion. Avoid choppy one-sentence paragraphs.";
}

export function maxTokensForWritingBatch(task: WritingTask): number {
  return task === 1 ? 4500 : 5500;
}

export function maxTokensForWritingOne(task: WritingTask): number {
  return task === 1 ? 1800 : 2400;
}
