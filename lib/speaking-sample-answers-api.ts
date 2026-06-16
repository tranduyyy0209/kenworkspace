import { z } from "zod";
import type { SpeakingPart } from "@/lib/ielts-speaking-feedback";
import {
  defaultSampleAnswerTags,
  isSampleAnswerBand65Quality,
  minSampleAnswerWords,
  PART2_SEGMENT_ORDER,
  PART13_SEGMENT_ORDER,
  type SampleAnswer,
  type SampleAnswerPart13SegmentType,
  type SampleAnswerPart2SegmentType,
  type SampleAnswerSegment,
  type SampleAnswerSegmentType,
} from "@/lib/speaking-sample-answers";

export const speakingSampleAnswersActionSchema = z.enum([
  "generate_batch",
  "generate_one",
]);

export const speakingSampleAnswersRequestSchema = z.object({
  action: speakingSampleAnswersActionSchema,
  part: z.enum(["1", "2", "3"]),
  questionText: z.string().min(1).max(4000),
  locale: z.enum(["en", "vi"]).optional(),
  existingTags: z.array(z.string().max(80)).max(20).optional(),
  /** When set, the sample must use this exact tag (batch progressive load). */
  tag: z.string().min(1).max(80).optional(),
});

export type SpeakingSampleAnswersRequest = z.infer<
  typeof speakingSampleAnswersRequestSchema
>;

const part13SegmentSchema = z.enum(["opinion", "reason", "example"]);
const part2SegmentSchema = z.enum([
  "context",
  "content",
  "reason_feeling",
  "conclusion",
]);

function segmentLimits(part: SpeakingPart) {
  if (part === "2") {
    return { minSegments: 4, maxSegments: 4, maxSegmentChars: 2000 };
  }
  return { minSegments: 3, maxSegments: 3, maxSegmentChars: part === "3" ? 800 : 400 };
}

function buildSampleSchema(part: SpeakingPart) {
  const limits = segmentLimits(part);
  const typeSchema = part === "2" ? part2SegmentSchema : part13SegmentSchema;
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

function band65QualityRules(part: SpeakingPart): string {
  const banned =
    part === "2"
      ? `- BAN Band-5 monologues: one short sentence per segment, "He is nice. We talk. I like him."`
      : `- BAN Band-5 templates:
  • "Well, I usually try to…" / "Yes, I do." as the whole opinion
  • "That's because it helps me…" with no extra clause
  • Bare "For example, I like…" with no relative clause
  • Three choppy sentences that do not link`;

  return `BAND 6.5 TARGET (not Band 5):
- Lexis: use topic collocations and spoken chunks (stay active, unwind, clear my head, fit around my schedule, the kind of place where…).
- Grammar: at least one relative clause (who/which/that/where/when) AND one subordinator (because/since/although/so that/which means).
- ${part === "1" ? "Part 1: 34–45 words total — each segment 1–2 linked sentences, not a list." : part === "3" ? "Part 3: 55–80 words — developed opinion with justification + concrete example." : "Part 2: 110–150 words, 8–12 sentences."}
${banned}`;
}

function naturalSpeechRules(part: SpeakingPart): string {
  const fillerNote =
    part === "1"
      ? "Use 1–2 natural fillers across the whole answer (e.g. well, actually, I mean)."
      : part === "2"
        ? "Use 3–5 natural fillers across the monologue (e.g. well, to be honest, what I mean is, you know)."
        : "Use 2–3 natural fillers across the answer (e.g. I suppose, to be honest, generally speaking).";

  return `NATURAL SPOKEN ENGLISH (critical — NOT choppy simple sentences):
- Write how a Band 6–6.5 candidate SPEAKS in the exam, not an essay or bullet list.
- ${
    part === "2"
      ? "Part 2 has 4 segments for coaching labels — but each segment must contain 2–3 FULL sentences (not one short sentence per segment). A 2-minute answer needs 8–12 sentences total."
      : "Each segment = 1–2 connected sentences that flow together."
  }
- ${fillerNote}
- Link ideas with connectors: because, so, although, and, but, which means, the thing is, as a result, on top of that.
- Add at least ONE relative clause per sample (who/which/that/where/when): e.g. "my friend, who I've known since school", "a place where we often meet".
- Vary sentence openings — do not start every sentence with "I".
- Use spoken chunks: "the reason why…", "what I like about…", "the kind of person who…", "it makes me feel…".
- BAD (do not write like this): "He is my friend. He is kind. We talk a lot. I like him."
- GOOD: "Well, the friend I'd like to talk about is Minh, who's been my classmate since high school and someone I can really open up to."`;
}

export function buildSampleAnswersSystemPrompt(part: SpeakingPart): string {
  const lengthNote =
    part === "2"
      ? "Part 2 answers MUST be full 1–2 minute monologues (about 110–150 words each), using exactly 4 segments: context → content → reason_feeling → conclusion."
      : part === "3"
        ? "Part 3 answers MUST be 55–80 words each, using exactly 3 segments: opinion → reason → example."
        : "Part 1 answers MUST be 34–45 words each, using exactly 3 segments: opinion → reason → example.";
  return `You write IELTS Speaking sample answers for Band 6.5 learners (lexis + grammar above Band 5).
Respond in JSON only. Answers must be in natural spoken English (not translated, not essay tone).
${lengthNote}
Each sample uses a different angle (tag). Split each answer into labeled segments for structure coaching.
Do NOT write short placeholder answers — meet the word-count targets.

${band65QualityRules(part)}

${naturalSpeechRules(part)}`;
}

function partGuidance(part: SpeakingPart): string {
  if (part === "1") {
    return `Part 1: ~34–45 words total. Band 6.5 spoken English — one flowing mini-answer, NOT three isolated Band-5 sentences.
Use EXACTLY 3 segments in this order (type must match):
1. opinion — Direct answer (7+ words). Vary openers: I'd actually say… / To be honest… / I tend to… — NOT just "Well, I usually…"
2. reason — 11+ words. Link with because/since/mainly because/so that/which means — add a second clause
3. example — 11+ words. MUST include a relative clause (who/which/that/where/when): e.g. "a café near my office, which is…", "my friend who…"`;
  }
  if (part === "2") {
    return `Part 2 cue card: ONE continuous monologue per sample — about 2 minutes spoken.
TARGET: 110–150 words AND 8–12 sentences total. Mandatory. NOT 4 sentences (one per segment).

Use EXACTLY 4 segments in this order (type must match) — each segment has MULTIPLE sentences:
1. context — 2–3 sentences: opener + who/what/when/where (min ~28 words)
2. content — 2–4 sentences: cover EVERY cue-card bullet woven together (min ~48 words)
3. reason_feeling — 2–3 sentences: feelings + why it matters (min ~28 words)
4. conclusion — 1–2 sentences: wrap-up (min ~18 words)

CRITICAL: Do NOT write only one sentence per segment. That is too short for a 2-minute answer.
Within each segment, sentences must connect — fillers, relative clauses, linking phrases.
Band 6–6.5 — clear and natural, not academic.`;
  }
  return `Part 3: ~55–80 words total. Band 6.5 — developed ideas, spoken not written.
Use EXACTLY 3 segments in this order (type must match):
1. opinion — Clear stance (I tend to think / In my view / I suppose) — 8+ words
2. reason — 12+ words. Justify with because/mainly because/the reason is — two linked clauses
3. example — 12+ words. Concrete illustration with a relative clause or comparison`;
}

function part2JsonExample(): string {
  return `{
      "tag": "Personal story",
      "segments": [
        { "type": "context", "text": "Well, I'd like to talk about my close friend Linh, who's someone I've known since we were at university together. We first met in our dorm back in 2019, and from the very beginning she struck me as the kind of person who's easy to open up to. Honestly, even now, whenever something's on my mind, she's usually the first person I think of calling." },
        { "type": "content", "text": "We usually catch up over coffee at a quiet café near my office, which is perfect because we can talk without rushing. Most of the time we chat about everyday stuff — work stress, family, weekend plans — but what I appreciate most is that she actually listens instead of just waiting for her turn. She also gives honest advice when I need it, even when it's not what I want to hear, and that makes our conversations feel really genuine." },
        { "type": "reason_feeling", "text": "To be honest, talking with her makes me feel relaxed because she never judges me, which is something I really value in a friendship. I always look forward to our catch-ups, especially after a tough week, because I know I'll leave feeling a bit lighter." },
        { "type": "conclusion", "text": "Overall, she's the kind of friend who makes life feel a bit easier, and I really hope we'll stay close for many years to come." }
      ]
    }`;
}

function part13JsonExample(part: SpeakingPart): string {
  if (part === "3") {
    return `{
      "tag": "Society angle",
      "segments": [
        { "type": "opinion", "text": "I tend to think it's become more important over the last decade, especially in big cities where people live busier lives." },
        { "type": "reason", "text": "The main reason is that many of us spend so much time online, which means we don't get enough face-to-face interaction unless we make an effort." },
        { "type": "example", "text": "For instance, a colleague of mine, who's quite introverted, only really opens up during team lunches, which shows how much setting matters." }
      ]
    }`;
  }
  return `{
      "tag": "Personal experience",
      "segments": [
        { "type": "opinion", "text": "Well, I'd actually say I enjoy it quite a lot, mainly because it fits around my schedule." },
        { "type": "reason", "text": "The main reason is that it helps me stay active without feeling burnt out, which is something I really need after long days at work." },
        { "type": "example", "text": "For instance, I often go jogging in a park near my flat, which is a quiet spot where I can clear my head before starting the day." }
      ]
    }`;
}

export function buildSampleAnswersBatchPrompt(
  req: SpeakingSampleAnswersRequest,
): string {
  const part = req.part as SpeakingPart;
  const tags = defaultSampleAnswerTags(part);
  const minWords = minSampleAnswerWords(part);
  const example = part === "2" ? part2JsonExample() : part13JsonExample(part);
  const structureRule =
    part === "2"
      ? "- Part 2: exactly 4 segments with types context, content, reason_feeling, conclusion in that order."
      : "- Part 1/3: exactly 3 segments with types opinion, reason, example in that order.";

  return `${partGuidance(part)}

Question / cue card:
${req.questionText}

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
${structureRule}
- Segment text should flow as one continuous speech when read aloud (spaces between segments).
- Every sample must pass Band 6.5 quality: relative clauses, subordination, collocations — NOT Band-5 simple chains.
- Tags must match the list above (English).
- Vary stories and sentence patterns across the 5 samples.`;
}

export function buildSampleAnswersOnePrompt(
  req: SpeakingSampleAnswersRequest,
): string {
  const part = req.part as SpeakingPart;
  const avoid = req.existingTags?.length
    ? `\nAvoid these tags/angles (already shown): ${req.existingTags.join(", ")}`
    : "";
  const tagLine = req.tag
    ? `\nUse this exact tag: "${req.tag}"`
    : "\nCreate a fresh tag (2–4 words, English).";
  const minWords = minSampleAnswerWords(part);
  const inner = part === "2" ? part2JsonExample() : part13JsonExample(part);

  return `${partGuidance(part)}

Question / cue card:
${req.questionText}
${avoid}
${tagLine}

Create ONE sample (min ${minWords} words${part === "2" ? ", min 8 sentences, 2–3 sentences per segment" : ""}).
Use relative clauses, fillers, collocations, and subordination — avoid Band-5 templates ("Well, I usually…", bare "For example, I like…").

Return JSON:
{
  "sample": ${inner}
}`;
}

function normalizePart13Type(raw: string): SampleAnswerPart13SegmentType {
  if (raw === "example" || raw === "extra" || raw === "result") return "example";
  if (raw === "reason") return "reason";
  return "opinion";
}

function orderPart13Segments(
  segments: SampleAnswerSegment[],
): SampleAnswerSegment[] {
  const byType = new Map(segments.map((s) => [s.type, s]));
  return PART13_SEGMENT_ORDER.map((type) => {
    const hit = byType.get(type);
    return hit ?? { type, text: "" };
  }).filter((s) => s.text.trim().length > 0);
}

function normalizePart2Type(raw: string): SampleAnswerPart2SegmentType {
  if (raw === "content" || raw === "reason_feeling" || raw === "conclusion") {
    return raw;
  }
  return "context";
}

function orderPart2Segments(
  segments: SampleAnswerSegment[],
): SampleAnswerSegment[] {
  const byType = new Map(segments.map((s) => [s.type, s]));
  return PART2_SEGMENT_ORDER.map((type) => {
    const hit = byType.get(type);
    return hit ?? { type, text: "" };
  }).filter((s) => s.text.trim().length > 0);
}

function toSampleAnswer(
  raw: z.infer<ReturnType<typeof buildSampleSchema>>,
  index: number,
  part: SpeakingPart,
): SampleAnswer {
  let segments: SampleAnswerSegment[] =
    part === "2"
      ? raw.segments.map((s) => ({
          type: normalizePart2Type(s.type),
          text: s.text.trim(),
        }))
      : raw.segments.map((s) => ({
          type: normalizePart13Type(s.type),
          text: s.text.trim(),
        }));

  if (part === "2") {
    segments = orderPart2Segments(segments);
  } else {
    segments = orderPart13Segments(segments);
  }

  return {
    id: `sample-${Date.now()}-${index}`,
    tag: raw.tag.trim(),
    segments,
  };
}

export function parseSampleAnswersBatch(
  raw: string,
  part: SpeakingPart,
): SampleAnswer[] | null {
  try {
    const sampleSchema = buildSampleSchema(part);
    const parsed = z
      .object({ samples: z.array(sampleSchema).min(1).max(8) })
      .parse(JSON.parse(raw));
    return parsed.samples.map((s, i) => toSampleAnswer(s, i, part));
  } catch {
    return null;
  }
}

export function parseSampleAnswerOne(
  raw: string,
  part: SpeakingPart,
): SampleAnswer | null {
  try {
    const sampleSchema = buildSampleSchema(part);
    const parsed = z.object({ sample: sampleSchema }).parse(JSON.parse(raw));
    return toSampleAnswer(parsed.sample, 0, part);
  } catch {
    return null;
  }
}

export function filterSamplesByMinWords(
  samples: SampleAnswer[],
  part: SpeakingPart,
): SampleAnswer[] {
  return samples.filter((s) => isSampleAnswerBand65Quality(s, part));
}

export function band65RetryNote(part: SpeakingPart): string {
  if (part === "2") {
    return "Previous answers were too short or too simple. Each Part 2 sample MUST be 110–150 words, 8–12 sentences, with 2–3 sentences per segment and relative clauses. Rewrite all 5.";
  }
  if (part === "3") {
    return "Previous answers sounded Band 5. Each sample needs 55+ words, subordinating clauses, a relative clause in the example, and richer vocabulary. Avoid choppy I think / For example templates.";
  }
  return "Previous answers sounded Band 5 (too simple). Each Part 1 sample needs 34+ words. Include relative clauses in the example, varied openers, and collocations. BAN: 'Well, I usually try to…', 'That's because it helps me stay active' without extra clause, bare 'For example, I like jogging…'. Match the JSON example quality.";
}

export function maxTokensForBatch(part: SpeakingPart): number {
  if (part === "2") return 5500;
  if (part === "3") return 3200;
  return 2600;
}

export function maxTokensForOne(part: SpeakingPart): number {
  if (part === "2") return 2400;
  if (part === "3") return 900;
  return 650;
}
