import type { Flashcard } from "@/lib/flashcard-storage";
import {
  flashcardQuizWordLabel,
  flashcardSurfaceLemma,
} from "@/lib/flashcard-display";
import type { AiGapQuestion } from "@/lib/flashcard-quiz-ai";
import { buildWrongUsageSentences } from "@/lib/flashcard-sentence-distractors";
import {
  pickMixedLemmaDistractors,
  pickSemanticGlossDistractors,
} from "@/lib/flashcard-quiz-external-pool";
import {
  cardContextGloss,
  formatContextOptionLabel,
} from "@/lib/flashcard-context-gloss";
import { sanitizeQuizDisplayText, quizTextHasVietnamese } from "@/lib/flashcard-quiz-text-sanitize";
import { bracketHighlightInSentence } from "@/lib/flashcard-context-highlight";

/** Plain text from flashcard example HTML. */
export function examplePlainText(example: string): string {
  return sanitizeQuizDisplayText(example);
}

export function cardLemma(card: Flashcard): string {
  return flashcardSurfaceLemma(card.word, card.partOfSpeech);
}

/** Sentence-pick options: keep full example text (no mid-sentence chop). */
const SENTENCE_PICK_LABEL_MAX = 480;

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

/** Split learner example into sentences (for gap scoping and passage). */
export function splitExampleSentences(text: string): string[] {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return [];
  const parts = t
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);
  return parts.length > 0 ? parts : [t];
}

/** Keep gap fill on the single sentence that contains the blank (not the whole example). */
function gapScopeInExampleSentence(
  ex: string,
  idx: number,
  answerLen: number,
): { before: string; after: string } | null {
  const sentences = splitExampleSentences(ex);
  let searchFrom = 0;
  for (const sent of sentences) {
    const start = ex.indexOf(sent, searchFrom);
    if (start < 0) {
      searchFrom += sent.length;
      continue;
    }
    const end = start + sent.length;
    if (idx >= start && idx + answerLen <= end) {
      const local = idx - start;
      return {
        before: sent.slice(0, local),
        after: sent.slice(local + answerLen),
      };
    }
    searchFrom = end;
  }
  return null;
}

/** Sentence with the target word emphasized for display (plain text). */
export function highlightWordInExample(
  example: string,
  target: Flashcard,
): string | null {
  const ex = examplePlainText(example);
  if (!ex || ex.length < 12) return null;

  const lemma = cardLemma(target);
  const word = target.word.trim().split(/\s+/)[0]!;
  const highlighted = bracketHighlightInSentence(ex, lemma, lemma);
  if (highlighted.includes("[")) return highlighted;
  if (word.toLowerCase() !== lemma.toLowerCase()) {
    const byWord = bracketHighlightInSentence(ex, word, lemma);
    if (byWord.includes("[")) return byWord;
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
  const correct = cardContextGloss(target);
  if (!contextSentence || !correct) return null;

  const plainSentence = contextSentence.replace(/\[|\]/g, "");
  const picks = pickSemanticGlossDistractors(correct, target, pool, plainSentence);
  if (picks.length < 2) return null;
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

  const picks = buildWrongUsageSentences(
    target.word,
    correctEx,
    target.partOfSpeech,
    3,
  );
  if (picks.length < 2) return null;

  const options = shuffle([
    {
      id: target.id,
      label:
        correctEx.length <= SENTENCE_PICK_LABEL_MAX
          ? correctEx
          : `${correctEx.slice(0, SENTENCE_PICK_LABEL_MAX - 1)}…`,
    },
    ...picks.map((label, i) => ({
      id: `sent-d${i}`,
      label:
        label.length <= SENTENCE_PICK_LABEL_MAX
          ? label
          : `${label.slice(0, SENTENCE_PICK_LABEL_MAX - 1)}…`,
    })),
  ]);

  return {
    lemma: flashcardQuizWordLabel(target.word, target.partOfSpeech),
    options,
    correctId: target.id,
  };
}

/** Remove `word(pos) = gloss` artifacts from AI sentence options. */
export function sanitizeSentencePickLabels(
  options: { id: string; label: string }[],
  card: Flashcard,
): { id: string; label: string }[] {
  const raw = card.word.trim();
  const surface = flashcardSurfaceLemma(card.word, card.partOfSpeech);
  if (!raw || !surface) {
    return options
      .map((o) => ({
        ...o,
        label: sanitizeQuizDisplayText(o.label),
      }))
      .filter((o) => o.label.length >= 8 && !quizTextHasVietnamese(o.label));
  }
  return options
    .map((o) => {
      let label = sanitizeQuizDisplayText(o.label);
      if (raw.length > 2 && raw !== surface) {
        label = label.split(raw).join(surface);
      }
      const messy = raw.replace(/\s*=\s*.*$/, "").trim();
      if (messy.length > 2 && messy !== surface) {
        label = label.split(messy).join(surface);
      }
      return { ...o, label: label.replace(/\s+/g, " ").trim() };
    })
    .filter((o) => o.label.length >= 8 && !quizTextHasVietnamese(o.label));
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
  const scoped = gapScopeInExampleSentence(ex, idx, answer.length);
  return {
    before: scoped?.before ?? ex.slice(0, idx),
    after: scoped?.after ?? ex.slice(idx + answer.length),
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
  const picks = pickMixedLemmaDistractors(correctLabel, target, pool);
  if (picks.length < 2) return null;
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
  if (aw.length === 1 && bw.length >= 2 && aw[0] === bw[0]) return true;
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
