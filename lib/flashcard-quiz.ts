import type { Flashcard } from "@/lib/flashcard-storage";
import { flashcardHeading } from "@/lib/flashcard-display";
import type { AiGapQuestion } from "@/lib/flashcard-quiz-ai";

/** Plain text from flashcard example HTML. */
export function examplePlainText(example: string): string {
  return example
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function cardLemma(card: Flashcard): string {
  return flashcardHeading(card.word, card.partOfSpeech).lemma;
}

function shortDef(card: Flashcard, max = 72): string {
  const d = (card.definition || "").trim();
  if (!d) return "—";
  const plain = d.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  return `${plain.slice(0, max - 1)}…`;
}

function truncateSentence(s: string, max = 110): string {
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Sentence with the target word emphasized for display (plain text). */
export function highlightWordInExample(
  example: string,
  target: Flashcard,
): string | null {
  const ex = examplePlainText(example);
  if (!ex || ex.length < 12) return null;

  const lemma = cardLemma(target);
  const patterns = [
    new RegExp(`\\b(${escapeRegex(lemma)})\\b`, "i"),
    new RegExp(
      `\\b(${escapeRegex(target.word.trim().split(/\s+/)[0]!)})\\b`,
      "i",
    ),
  ];

  for (const re of patterns) {
    if (re.test(ex)) {
      return ex.replace(re, "[$1]");
    }
  }
  return ex;
}

/**
 * In-context meaning: read the example sentence, pick the right gloss.
 * Prompt is the sentence (not the definition text).
 */
export function buildContextMeaningMc(
  target: Flashcard,
  pool: Flashcard[],
): {
  lemma: string;
  contextSentence: string;
  options: { id: string; label: string }[];
  correctId: string;
} | null {
  const contextSentence = highlightWordInExample(target.example, target);
  const correct = shortDef(target);
  if (!contextSentence || correct === "—") return null;

  const distractors = pool
    .filter((c) => c.id !== target.id)
    .map((c) => shortDef(c, 56))
    .filter((d) => d !== "—" && d.toLowerCase() !== correct.toLowerCase());

  const unique = [...new Set(distractors)];
  const picks = shuffle(unique).slice(0, 3);
  const options = shuffle([
    { id: target.id, label: correct },
    ...picks.map((label, i) => ({ id: `ctx-d${i}`, label })),
  ]);

  return {
    lemma: cardLemma(target),
    contextSentence,
    options,
    correctId: target.id,
  };
}

/**
 * Usage: given the word, pick the example sentence that uses it (not a definition).
 */
export function buildSentencePickMc(
  target: Flashcard,
  pool: Flashcard[],
): {
  lemma: string;
  options: { id: string; label: string }[];
  correctId: string;
} | null {
  const correctEx = examplePlainText(target.example);
  if (!correctEx || correctEx.length < 12) return null;

  const others = pool
    .filter((c) => c.id !== target.id)
    .map((c) => examplePlainText(c.example))
    .filter(
      (ex) =>
        ex.length >= 12 &&
        ex.toLowerCase() !== correctEx.toLowerCase(),
    );

  const unique = [...new Set(others)];
  const picks = shuffle(unique).slice(0, 3);
  if (picks.length < 2) return null;

  const options = shuffle([
    {
      id: target.id,
      label: truncateSentence(correctEx, 120),
    },
    ...picks.map((label, i) => ({
      id: `sent-d${i}`,
      label: truncateSentence(label, 120),
    })),
  ]);

  return {
    lemma: cardLemma(target),
    options,
    correctId: target.id,
  };
}

/** Build gap-fill from example; returns null if no suitable sentence. */
export function buildGapQuestion(
  target: Flashcard,
): { before: string; after: string; answer: string; full: string } | null {
  const lemma = cardLemma(target);
  const ex = examplePlainText(target.example);
  if (!ex || ex.length < 12) return null;

  const patterns = [
    new RegExp(`\\b${escapeRegex(lemma)}\\b`, "i"),
    new RegExp(`\\b${escapeRegex(target.word.trim().split(/\s+/)[0]!)}\\b`, "i"),
  ];

  let match: RegExpExecArray | null = null;
  for (const re of patterns) {
    const m = re.exec(ex);
    if (m) {
      match = m;
      break;
    }
  }
  if (!match) return null;

  const answer = match[0]!;
  const idx = match.index!;
  return {
    before: ex.slice(0, idx),
    after: ex.slice(idx + answer.length),
    answer,
    full: ex,
  };
}

/** Gap as multiple choice — word not shown in UI until answered. */
export function buildGapMcQuestion(
  target: Flashcard,
  pool: Flashcard[],
): {
  before: string;
  after: string;
  correctId: string;
  options: { id: string; label: string }[];
} | null {
  const gap = buildGapQuestion(target);
  if (!gap) return null;

  const correctLabel = gap.answer;
  const distractors = pool
    .filter((c) => c.id !== target.id)
    .map((c) => cardLemma(c))
    .filter(
      (l) =>
        l.toLowerCase() !== correctLabel.toLowerCase() &&
        l.length > 0,
    );

  const unique = [...new Set(distractors)];
  const picks = shuffle(unique).slice(0, 3);
  const options = shuffle([
    { id: target.id, label: correctLabel },
    ...picks.map((label, i) => ({ id: `gap-d${i}`, label })),
  ]);

  return {
    before: gap.before,
    after: gap.after,
    correctId: target.id,
    options,
  };
}

function normalizeGapToken(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/[^\p{L}\p{N}\s'-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function gapAnswerMatches(input: string, expected: string): boolean {
  const a = normalizeGapToken(input);
  const b = normalizeGapToken(expected);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.replace(/'/g, "") === b.replace(/'/g, "")) return true;
  const aw = a.split(" ");
  const bw = b.split(" ");
  if (aw.length === bw.length && aw.every((w, i) => w === bw[i])) return true;
  return false;
}

/** Resolve the blank answer from AI gap JSON or legacy MC options. */
export function gapExpectedAnswer(
  gap: Pick<AiGapQuestion, "answer" | "options" | "correctId">,
  card?: Flashcard,
): string {
  const explicit = gap.answer?.trim();
  if (explicit) return explicit;
  const fromOpt = gap.options?.find((o) => o.id === gap.correctId)?.label?.trim();
  if (fromOpt) return fromOpt;
  if (card) return cardLemma(card);
  return "";
}

export function gapTypedAnswerCorrect(
  input: string,
  gap: Pick<AiGapQuestion, "answer" | "options" | "correctId">,
  card?: Flashcard,
): boolean {
  const expected = gapExpectedAnswer(gap, card);
  if (!expected) return false;
  const alts = card ? [cardLemma(card), card.word.trim()] : [];
  const candidates = [expected, ...alts].filter(
    (v, i, arr) => v && arr.indexOf(v) === i,
  );
  return candidates.some((c) => gapAnswerMatches(input, c));
}

/** @deprecated Use buildContextMeaningMc — kept for any external imports */
export function buildMcQuestion(
  target: Flashcard,
  pool: Flashcard[],
): { prompt: string; options: { id: string; label: string }[]; correctId: string } | null {
  const ctx = buildContextMeaningMc(target, pool);
  if (!ctx) return null;
  return {
    prompt: ctx.lemma,
    options: ctx.options,
    correctId: ctx.correctId,
  };
}

/** @deprecated Use buildSentencePickMc */
export function buildReverseMcQuestion(
  target: Flashcard,
  pool: Flashcard[],
): { prompt: string; options: { id: string; label: string }[]; correctId: string } | null {
  const sent = buildSentencePickMc(target, pool);
  if (!sent) return null;
  return {
    prompt: sent.lemma,
    options: sent.options,
    correctId: sent.correctId,
  };
}
