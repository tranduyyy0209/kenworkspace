import { NextResponse } from "next/server";
import { createOpenAI } from "@/lib/openai-client";
import { z } from "zod";
import { getAuthUser } from "@/lib/get-auth-user";
import { checkFlashcardQuizRateLimit } from "@/lib/flashcard-quiz-rate-limit";
import { stripMarkdownEmphasis, type AiCardQuiz } from "@/lib/flashcard-quiz-ai";
import {
  optionContainsTargetPhrase,
  quizTargetPhrases,
} from "@/lib/flashcard-sentence-distractors";
import { isValidContextOptionLabel } from "@/lib/flashcard-context-gloss";
import { isPlausibleSentencePickOption } from "@/lib/flashcard-sentence-pick-quality";
import { passageBlankIds } from "@/lib/flashcard-passage-render";
import { passageCopiesLearnerExample } from "@/lib/flashcard-passage-validate";
import { buildGapQuestion } from "@/lib/flashcard-quiz";
import { normalizeOrderPhrase } from "@/lib/flashcard-quiz-order";
import { quizHasAnyStep } from "@/lib/flashcard-quiz-practice";
import {
  alignHighlightToSentence,
  normalizeQuizSentence,
} from "@/lib/flashcard-context-highlight";
import {
  sanitizeQuizDisplayText,
  quizTextHasVietnamese,
} from "@/lib/flashcard-quiz-text-sanitize";
import { formatContextQuizOptionLabel } from "@/lib/flashcard-context-gloss";
import { shuffleQuizMcOptions } from "@/lib/flashcard-quiz-present";
import { sanitizeGenerateQuizRequestBody } from "@/lib/flashcard-generate-quiz-body";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4.1-mini";

/** Netlify/Vercel: full 5-block quiz often exceeds the default ~10s Lambda limit. */
export const runtime = "nodejs";
export const maxDuration = 60;

const cardSchema = z.object({
  word: z.string().min(1).max(120),
  definition: z.string().max(1200).optional(),
  example: z.string().max(2000).optional(),
  partOfSpeech: z.string().max(40).optional(),
});

const bodySchema = z.object({
  card: cardSchema,
  poolHints: z
    .array(
      z.object({
        word: z.string().max(120),
        definition: z.string().max(400).optional(),
      }),
    )
    .max(10)
    .optional(),
  /** Client practice session id — forces new sentences each round. */
  sessionKey: z.string().max(80).optional(),
  /** When true, only generate the passage cloze block (retry after full quiz). */
  passageOnly: z.boolean().optional(),
  /** When true, only generate a fresh word-order sentence (practice retry). */
  orderOnly: z.boolean().optional(),
  /** Hub practice: skip passage block for a faster single OpenAI call. */
  practiceFast: z.boolean().optional(),
});

function referenceOrderSentence(card: z.infer<typeof cardSchema>): string | null {
  const gap = buildGapQuestion({
    id: "",
    setId: "",
    word: card.word,
    definition: card.definition ?? "",
    example: card.example ?? "",
    partOfSpeech: card.partOfSpeech,
    createdAt: "",
  });
  if (!gap) return null;
  return `${gap.before}${gap.answer}${gap.after}`.replace(/\s+/g, " ").trim();
}

const feedbackReasonSchema = z.enum([
  "category",
  "collocation",
  "grammar",
  "unnatural",
]);

/** Parse-time schema — explanation is optional (practiceFast prompt omits it on sentence MC). */
const parseOptionSchema = z.object({
  id: z.string().min(1).max(8),
  label: z.string().min(1).max(320),
  explanation: z.string().max(160).optional(),
  explanationDetail: z.string().max(280).optional(),
  wrongHighlight: z.string().max(80).optional(),
  microTip: z.string().max(120).optional(),
  reasonType: feedbackReasonSchema.optional(),
});

const quizSchema = z.object({
  context: z
    .object({
      prompt: z.string().min(1).max(300),
      sentence: z.string().min(8).max(400),
      highlight: z.string().min(1).max(80),
      contextClue: z.string().max(200).optional(),
      options: z.array(parseOptionSchema).min(3).max(4),
      correctId: z.string().min(1).max(8),
    })
    .nullable(),
  sentence: z
    .object({
      prompt: z.string().min(1).max(300),
      lemma: z.string().min(1).max(120),
      options: z.array(parseOptionSchema).min(3).max(4),
      correctId: z.string().min(1).max(8),
    })
    .nullable(),
  gap: z
    .object({
      prompt: z.string().min(1).max(300),
      before: z.string().max(300),
      after: z.string().max(300),
      answer: z.string().min(1).max(80),
    })
    .nullable(),
  order: z
    .object({
      prompt: z.string().min(1).max(300),
      phrase: z.string().min(1).max(480),
      bank: z.array(z.string().min(1).max(48)).min(4).max(16),
      correctTokens: z.array(z.string().min(1).max(48)).min(4).max(14),
    })
    .nullable(),
  passage: z
    .object({
      instruction: z.string().min(1).max(400),
      title: z.string().max(120).optional(),
      passage: z.string().min(80).max(1200),
      blanks: z.array(
        z.object({
          id: z.string().min(1).max(4),
          options: z.array(parseOptionSchema).min(3).max(4),
          correctId: z.string().min(1).max(8),
        }),
      ),
    })
    .nullable(),
});

const QUIZ_BLOCK_KEYS = [
  "context",
  "sentence",
  "gap",
  "order",
  "passage",
] as const;

function normalizeQuizObject(raw: unknown): Record<string, unknown> {
  const o =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? { ...(raw as Record<string, unknown>) }
      : {};
  for (const k of QUIZ_BLOCK_KEYS) {
    if (!(k in o)) o[k] = null;
  }
  return o;
}

function parseQuizJson(raw: string): z.infer<typeof quizSchema> {
  const json = raw.replace(/^```(?:json)?\n?/i, "").replace(/\n?```$/i, "");
  return quizSchema.parse(normalizeQuizObject(JSON.parse(json)));
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function validateMc(
  block: {
    options: { id: string; label: string }[];
    correctId: string;
  } | null,
): typeof block {
  if (!block) return null;
  const ids = new Set(block.options.map((o) => o.id));
  if (!ids.has(block.correctId) || block.options.length < 3) return null;
  const labels = block.options.map((o) => o.label.toLowerCase());
  if (new Set(labels).size !== labels.length) return null;
  return block;
}

function validateContext(
  block: {
    options: { id: string; label: string }[];
    correctId: string;
  } | null,
): typeof block {
  const base = validateMc(block);
  if (!base) return null;
  const formatted = base.options.map((o) => ({
    ...o,
    label: formatContextQuizOptionLabel(o.label),
  }));
  if (formatted.some((o) => !o.label || !isValidContextOptionLabel(o.label))) {
    return null;
  }
  return { ...base, options: formatted };
}

function validateSentencePick(
  block: {
    options: { id: string; label: string }[];
    correctId: string;
  } | null,
  targetWord: string,
  partOfSpeech?: string,
): typeof block {
  const base = validateMc(block);
  if (!base) return null;
  const phrases = quizTargetPhrases(targetWord, partOfSpeech);
  if (phrases.length === 0) return null;
  const allIncludeTarget = base.options.every((o) =>
    optionContainsTargetPhrase(stripMarkdownEmphasis(o.label), phrases),
  );
  if (!allIncludeTarget) return null;
  const correctLabel =
    stripMarkdownEmphasis(
      base.options.find((o) => o.id === base.correctId)?.label ?? "",
    );
  return base.options.every((o) =>
    isPlausibleSentencePickOption(
      stripMarkdownEmphasis(o.label),
      phrases,
      correctLabel,
    ),
  )
    ? base
    : null;
}

function validateTypedGap(
  block: {
    prompt: string;
    before: string;
    after: string;
    answer: string;
  } | null,
): typeof block {
  if (!block) return null;
  const answer = block.answer.trim();
  if (!answer) return null;
  if (!block.before.trim() && !block.after.trim()) return null;
  return block;
}

function tokenMultiset(tokens: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of tokens) {
    const k = t.toLowerCase();
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function validateOrder(
  block: {
    prompt: string;
    phrase: string;
    bank: string[];
    correctTokens: string[];
  } | null,
  rejectReferencePhrase?: string | null,
): typeof block {
  if (!block) return null;
  if (block.correctTokens.length < 4) return null;
  const bankM = tokenMultiset(block.bank);
  const needM = tokenMultiset(block.correctTokens);
  if (bankM.size !== needM.size) return null;
  for (const [k, n] of needM) {
    if (bankM.get(k) !== n) return null;
  }
  const reject = rejectReferencePhrase?.trim();
  if (reject) {
    const phrase = normalizeOrderPhrase(block.phrase);
    const ref = normalizeOrderPhrase(reject);
    if (phrase && ref && phrase === ref) return null;
  }
  return block;
}

function validatePassage(
  block: {
    instruction: string;
    title?: string;
    passage: string;
    blanks: {
      id: string;
      options: { id: string; label: string }[];
      correctId: string;
    }[];
  } | null,
  example: string,
): typeof block {
  if (!block) return null;
  const ids = passageBlankIds(block.passage);
  if (ids.length < 1 || ids.length > 4) return null;
  if (block.blanks.length !== ids.length) return null;
  for (const id of ids) {
    if (!block.blanks.some((b) => b.id === id)) return null;
  }
  for (const blank of block.blanks) {
    if (!validateMc(blank)) return null;
  }
  if (example && passageCopiesLearnerExample(block.passage, example)) return null;
  return block;
}

export async function POST(req: Request) {
  const user = await getAuthUser(req);
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!process.env.OPENAI_API_KEY) {
    return NextResponse.json(
      { error: "Quiz generation unavailable (missing API key)" },
      { status: 503 },
    );
  }

  const rate = checkFlashcardQuizRateLimit(user.id);
  if (!rate.ok) {
    return NextResponse.json(
      {
        error: "Too many quiz requests — try again shortly",
        retryAfterMs: rate.retryAfterMs,
      },
      { status: 429 },
    );
  }

  let body: z.infer<typeof bodySchema>;
  try {
    const raw = await req.json();
    body = bodySchema.parse(sanitizeGenerateQuizRequestBody(raw));
  } catch (e) {
    console.error("flashcards generate-quiz invalid body", e);
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const word = body.card.word.trim();
  if (!word) {
    return NextResponse.json(
      { error: "Card word is required for quiz generation" },
      { status: 422 },
    );
  }
  const definition = stripHtml(body.card.definition ?? "");
  const example = stripHtml(body.card.example ?? "");
  const pos = (body.card.partOfSpeech ?? "").trim();
  const poolHints = (body.poolHints ?? [])
    .map((h) => ({
      word: h.word.trim(),
      definition: stripHtml(h.definition ?? "").slice(0, 200),
    }))
    .filter((h) => h.word.length > 0);

  const sessionKey = (body.sessionKey ?? "").trim();
  const passageOnly = body.passageOnly === true;
  const orderOnly = body.orderOnly === true;
  const practiceFast = body.practiceFast === true;
  const orderReferencePhrase = referenceOrderSentence(body.card);
  const variationBlock = sessionKey
    ? `
PRACTICE SESSION (id: ${sessionKey}):
- Generate wholly NEW sentences and passage wording for this request — do not reuse stock templates from prior runs.
- Vary scenario, collocations, and supporting details; only the target word/phrase and learner meaning stay fixed.
- For "order", rebuild a different sentence than the reference example when possible (same meaning, new surface form).
`
    : "";

  const poolList =
    poolHints.length > 0
      ? poolHints.map((h) => `• ${h.word}${h.definition ? `: ${h.definition}` : ""}`).join("\n")
      : "• (none)";

  if (orderOnly) {
    const orderPrompt = `You write ONE new English sentence for a word-order drill (B2–C1).
${variationBlock}
TARGET CARD:
- Word/phrase: ${word}
${pos ? `- Part of speech: ${pos}` : ""}
${definition ? `- Meaning: ${definition.slice(0, 400)}` : ""}
${example ? `- Reference example (meaning only — do NOT copy or lightly edit this sentence): ${example.slice(0, 350)}` : ""}

Rules:
- Write a NEW sentence (4–14 words) that uses the target naturally in a different situation than the reference example.
- "correctTokens" = every word in order; "bank" = same words shuffled; "phrase" = full sentence with spaces.
- English only. JSON only:
{ "order": { "prompt": "Put the words in order to make a correct sentence (tap each word).", "phrase": "...", "bank": ["..."], "correctTokens": ["..."] } }`;

    try {
      const resp = await openai.chat.completions.create({
        model: MODEL,
        messages: [{ role: "user", content: orderPrompt }],
        temperature: sessionKey ? 0.92 : 0.85,
        max_tokens: 500,
      });
      const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
      const parsed = parseQuizJson(raw);
      const order =
        parsed.order && validateOrder(parsed.order, orderReferencePhrase)
          ? {
              type: "order" as const,
              prompt: parsed.order.prompt,
              phrase: stripMarkdownEmphasis(parsed.order.phrase),
              bank: parsed.order.bank.map((t) => stripMarkdownEmphasis(t)),
              correctTokens: parsed.order.correctTokens.map((t) =>
                stripMarkdownEmphasis(t),
              ),
            }
          : null;
      if (!order) {
        return NextResponse.json(
          { error: "Could not generate order sentence" },
          { status: 422 },
        );
      }
      return NextResponse.json({
        quiz: shuffleQuizMcOptions({
          context: null,
          sentence: null,
          gap: null,
          order,
          passage: null,
        }),
        source: "ai" as const,
      });
    } catch (e) {
      console.error("flashcards generate-quiz orderOnly", e);
      return NextResponse.json(
        { error: "Order generation failed" },
        { status: 500 },
      );
    }
  }

  if (passageOnly) {
    const passagePrompt = `You write ONE IELTS Reading-style cloze passage for vocabulary practice (B2–C1).
${variationBlock}
TARGET CARD:
- Word/phrase: ${word}
${pos ? `- Part of speech: ${pos}` : ""}
${definition ? `- Meaning: ${definition.slice(0, 500)}` : ""}
${example ? `- Reference example (for meaning only — do NOT paste this sentence into the passage): ${example.slice(0, 400)}` : ""}

LEARNER SET (use these words as wrong MC options when plausible):
${poolList}

PASSAGE RULES (critical):
- Write a NEW 90–140 word paragraph (academic/general tone). The passage text must not copy the reference example sentence.
- Use {{1}}, {{2}}, and optionally {{3}} (1–3 gaps). At least one gap tests the TARGET word/phrase.
- Per blank: four options (a–d), one correct. Wrong options must be the SAME semantic field (e.g. garage / gas station / parking lot / repair shop for a fuel blank — NOT unrelated words like fiancé or mystery).
- Do NOT pull wrong options from a learner vocabulary list; invent near-miss words in the same category. No IPA in option labels.
- Each option: "explanation" = ONE concrete human line (e.g. "❌ a person, not a place"). No jargon like "collocation" or "meaning mismatch". Optional "explanationDetail". Wrong "reasonType": category | collocation | grammar | unnatural.
- "instruction": e.g. "Read the passage and choose the best answer for each gap (A–D)."

Return JSON only:
{
  "context": null,
  "sentence": null,
  "gap": null,
  "order": null,
  "passage": { "instruction", "title"?, "passage": "... {{1}} ...", "blanks": [{"id":"1","options":[{"id","label","explanation"}], "correctId"}] }
}`;

    try {
      const resp = await openai.chat.completions.create({
        model: MODEL,
        messages: [{ role: "user", content: passagePrompt }],
        temperature: sessionKey ? 0.9 : 0.82,
        max_tokens: 1400,
      });
      const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
      const parsed = parseQuizJson(raw);
      const passage =
        parsed.passage && validatePassage(parsed.passage, example)
          ? {
              type: "passage" as const,
              instruction: parsed.passage.instruction,
              title: parsed.passage.title,
              passage: stripMarkdownEmphasis(parsed.passage.passage),
              blanks: parsed.passage.blanks.map((b) => ({
                id: b.id,
                options: b.options.map((o) => ({
                  ...o,
                  label: stripMarkdownEmphasis(o.label),
                })),
                correctId: b.correctId,
              })),
            }
          : null;
      if (!passage) {
        return NextResponse.json(
          { error: "Could not generate passage" },
          { status: 422 },
        );
      }
      const quiz = shuffleQuizMcOptions({
        context: null,
        sentence: null,
        gap: null,
        order: null,
        passage,
      });
      return NextResponse.json({ quiz, source: "ai" as const });
    } catch (e) {
      console.error("flashcards generate-quiz passageOnly", e);
      return NextResponse.json(
        { error: "Passage generation failed" },
        { status: 500 },
      );
    }
  }

  const prompt = practiceFast
    ? `You create IELTS-style English vocabulary practice (B2–C1) for one learner card. Avoid clichés, textbook tone, and obvious giveaways.
${variationBlock}
TARGET CARD:
- Word/phrase: ${word}
${pos ? `- Part of speech: ${pos}` : ""}
${definition ? `- Learner gloss (paraphrase; do NOT copy verbatim as the only correct answer): ${definition.slice(0, 500)}` : ""}
${example ? `- Reference example (for meaning only): ${example.slice(0, 400)}` : ""}

LEARNER SET (use for wrong MC options — words the learner has saved):
${poolList}

Generate FOUR exercise blocks as JSON (set "passage" to null — no reading passage for this fast round). Use option ids "a","b","c","d".

1) "context" — One NEW sentence with the target in "highlight". Four SHORT English paraphrases (max 14 words each). English only in options.

2) "sentence" — "lemma" = display form. Four FULL sentences, each containing the target phrase exactly once. Exactly ONE natural correct sentence.

3) "gap" — TYPED gap: "before" / "after" with "answer" = exact missing phrase.

4) "order" — NEW sentence (4–14 words) using the target. "correctTokens", shuffled "bank", full "phrase".

JSON only:
{
  "context": { "prompt", "sentence", "highlight", "options": [{"id","label","explanation"}], "correctId" } | null,
  "sentence": { "prompt", "lemma", "options": [{"id","label"}], "correctId" } | null,
  "gap": { "prompt", "before", "after", "answer" } | null,
  "order": { "prompt", "phrase", "bank": ["..."], "correctTokens": ["..."] } | null,
  "passage": null
}`
    : `You create IELTS-style English vocabulary practice (B2–C1) for one learner card. Avoid clichés, textbook tone, and obvious giveaways.
${variationBlock}
TARGET CARD:
- Word/phrase: ${word}
${pos ? `- Part of speech: ${pos}` : ""}
${definition ? `- Learner gloss (paraphrase; do NOT copy verbatim as the only correct answer): ${definition.slice(0, 500)}` : ""}
${example ? `- Reference example (for meaning only — NEVER paste verbatim into "passage"): ${example.slice(0, 400)}` : ""}

LEARNER SET (use for wrong MC options — words the learner has saved):
${poolList}

DISTRACTOR RULE (critical for every MC block with 4 options):
- Exactly ONE option is the correct answer for the TARGET card.
- Wrong options must be the SAME semantic field / usage type (similar verbs, similar nouns) — not obviously unrelated words.
- THREE wrong options from the learner set when possible; at most ONE unfamiliar B2–C1 word.
- Do not make wrong options absurd (e.g. "manifest" for a storage-space blank).

Generate FIVE exercise blocks as JSON. Use option ids "a","b","c","d".
FEEDBACK (every MC option):
- "explanation" = ONE specific line (✅/❌ ok). Wrong: state WHAT is wrong (tense, missing preposition, wrong object) — never "grammar, collocation, or sense" or "misuses X". Never quote or repeat the full option sentence (the UI shows the sentence separately).
- "wrongHighlight" (wrong only, internal): exact broken substring from "label" — not shown in the app; keep explanations outside the sentence text.
- "reasonType" (wrong only): grammar | collocation | unnatural | category — pick ONE.
- "explanationDetail" (optional): second line with the fix or contrast.
- Correct options: no "explanation" / "explanationDetail" (green feedback is visual only). Optional "microTip" only for phrasal verbs (pattern line, not a definition).
- Passage/gap wrong options: show how the line breaks if inserted; never only "doesn't fit". No IPA in labels.

1) "context" — One NEW sentence with the target in "highlight". Plain English only: no IPA (/…/), no slash variant lists (genre/types/kinds), no HTML entities. Four SHORT English paraphrases (max 14 words each). NEVER copy card definition, Vietnamese, or bilingual notes. Option labels must be complete phrases — never end on "that has" or "which is".

2) "sentence" — "lemma" = display form (e.g. "get rid of (phr.)"). Four FULL sentences (14–220 chars), each containing the target phrase exactly once. Exactly ONE natural correct sentence; THREE wrong sentences with realistic learner mistakes (wrong preposition, missing object, agreement error, wrong tense) — NEVER duplicate the target phrase, NEVER insert "to" before the phrase ("She to turned over"), NEVER use unrelated boilerplate like "The documents were …". Wrong options: wrongHighlight + reasonType + one-line explanation (mistake only). Correct option: omit "explanation".

3) "gap" — TYPED gap only (no options array). One sentence split into "before" / "after" with "answer" = exact missing phrase. Medium difficulty; distractors are NOT needed here.

4) "order" — Write ONE NEW sentence (4–14 words) using the target naturally. Do NOT copy or paraphrase the reference example — new situation and wording. "correctTokens" = words in order; "bank" = shuffled multiset; "phrase" = joined sentence. null if impossible.

5) "passage" — IELTS Reading style: 90–140 words, NEW paragraph (not the reference example). Academic/general tone. Use {{1}}, {{2}}, optionally {{3}} (1–3 gaps). At least one gap tests the TARGET phrase. Each blank: four options (a–d); wrong options mostly from the LEARNER SET. "instruction" like IELTS ("Read the passage and choose the best answer for each gap").

Rules:
- Medium–hard: no duplicate option wording; vary correct letters; avoid "all of the above" patterns.
- Do not reuse the learner definition verbatim in any MC option label.
- Context MC: English-only paraphrases; no Vietnamese characters; no copying saved card glosses. Every option must use English letters only.
- Set a block to null only if impossible.
- Unique option labels per blank.

JSON only:
{
  "context": { "prompt", "sentence", "highlight", "options": [{"id","label","explanation"}], "correctId" } | null,
  "sentence": { "prompt", "lemma", "options": [{"id","label","explanation","explanationDetail"?,"wrongHighlight"?,"microTip"?,"reasonType"?}], "correctId" } | null,
  "gap": { "prompt", "before", "after", "answer" } | null,
  "order": { "prompt", "phrase", "bank": ["..."], "correctTokens": ["..."] } | null,
  "passage": { "instruction", "title"?, "passage": "... {{1}} ... {{2}} ...", "blanks": [{"id":"1","options":[{"id","label","explanation","explanationDetail"?,"reasonType"?}],"correctId"}] } | null
}`;

  try {
    const resp = await openai.chat.completions.create({
      model: MODEL,
      messages: [{ role: "user", content: prompt }],
      temperature: sessionKey ? 0.88 : 0.78,
      max_tokens: practiceFast ? 1400 : 2200,
    });

    const raw = resp.choices[0]?.message?.content?.trim() ?? "{}";
    const parsed = parseQuizJson(raw);

    const rawQuiz: AiCardQuiz = {
      context:
        parsed.context && validateContext(parsed.context)
          ? (() => {
              const sentence = normalizeQuizSentence(parsed.context.sentence);
              const highlightRaw = stripMarkdownEmphasis(
                parsed.context.highlight,
              );
              return {
                type: "context" as const,
                prompt: parsed.context.prompt,
                sentence,
                highlight: alignHighlightToSentence(
                  sentence,
                  highlightRaw,
                  word,
                ),
                contextClue: parsed.context.contextClue
                  ? stripMarkdownEmphasis(parsed.context.contextClue)
                  : undefined,
                options: parsed.context.options.map((o) => ({
                  ...o,
                  label: formatContextQuizOptionLabel(o.label),
                })),
                correctId: parsed.context.correctId,
              };
            })()
          : null,
      sentence:
        parsed.sentence && validateSentencePick(parsed.sentence, word, pos)
          ? {
              type: "sentence",
              prompt: parsed.sentence.prompt,
              lemma: parsed.sentence.lemma,
              options: parsed.sentence.options
                .map((o) => ({
                  ...o,
                  label: sanitizeQuizDisplayText(stripMarkdownEmphasis(o.label)),
                }))
                .filter(
                  (o) => o.label.length >= 8 && !quizTextHasVietnamese(o.label),
                ),
              correctId: parsed.sentence.correctId,
            }
          : null,
      gap:
        parsed.gap && validateTypedGap(parsed.gap)
          ? {
              type: "gap",
              prompt: "Type the missing phrase:",
              before: stripMarkdownEmphasis(parsed.gap.before),
              after: stripMarkdownEmphasis(parsed.gap.after),
              answer: stripMarkdownEmphasis(parsed.gap.answer).trim(),
              options: [],
              correctId: "",
            }
          : null,
      order:
        parsed.order && validateOrder(parsed.order, orderReferencePhrase)
          ? {
              type: "order",
              prompt: parsed.order.prompt,
              phrase: stripMarkdownEmphasis(parsed.order.phrase),
              bank: parsed.order.bank.map((t) => stripMarkdownEmphasis(t)),
              correctTokens: parsed.order.correctTokens.map((t) =>
                stripMarkdownEmphasis(t),
              ),
            }
          : null,
      passage:
        parsed.passage && validatePassage(parsed.passage, example)
          ? {
              type: "passage",
              instruction: parsed.passage.instruction,
              title: parsed.passage.title,
              passage: stripMarkdownEmphasis(parsed.passage.passage),
              blanks: parsed.passage.blanks.map((b) => ({
                id: b.id,
                options: b.options.map((o) => ({
                  ...o,
                  label: stripMarkdownEmphasis(o.label),
                })),
                correctId: b.correctId,
              })),
            }
          : null,
    };

    const quiz = shuffleQuizMcOptions(rawQuiz);

    if (!quizHasAnyStep(quiz)) {
      return NextResponse.json(
        { error: "Could not generate quiz for this card" },
        { status: 422 },
      );
    }

    return NextResponse.json({ quiz, source: "ai" as const });
  } catch (e) {
    console.error("flashcards generate-quiz", e);
    return NextResponse.json(
      { error: "Quiz generation failed" },
      { status: 500 },
    );
  }
}
