import { sanitizeMcOptionLabel } from "@/lib/flashcard-display";
import type { Flashcard } from "@/lib/flashcard-storage";
import { gapExpectedAnswer } from "@/lib/flashcard-quiz";
import type { AiGapQuestion } from "@/lib/flashcard-quiz-ai";
import { stripGapMcOptions } from "@/lib/flashcard-quiz-practice";
import { pickPassageCategoryDistractors } from "@/lib/flashcard-passage-distractors";
import { rebuildLemmaMcOptions } from "@/lib/flashcard-quiz-external-pool";

/** Contexts where many different words could fill the blank fairly. */
const OPEN_ENDED_BEFORE = [
  /\bevery\s+\w+\s+\w+\s+on\s+(our|my|your|their|his|her)\s*$/i,
  /\bspecial\s+\w+\s+on\s+(our|my|your)\s*$/i,
  /\bon\s+(our|my|your|their|his|her)\s*$/i,
  /\bfor\s+(our|my|your)\s+\w+\s*$/i,
  /\bat\s+(our|my|your)\s+\w+\s*$/i,
  /\bin\s+(our|my|your)\s+\w+\s*$/i,
];

/** Blanks where the surrounding text strongly points to one answer. */
const STRONG_TYPING_BEFORE = [
  /\b(to|need to|must|should|will|would|can|could|may|might)\s*$/i,
  /\b(company|firm|government|they|we)\s+may\s*$/i,
  /\bhad to\s*$/i,
  /\bthe\s+\w+\s+may\s*$/i,
];

const STRONG_TYPING_AFTER = [
  /^\s+up\b/i,
  /^\s+up\s+/i,
  /^\s+down\b/i,
  /^\s+off\b/i,
  /^\s+out\b/i,
  /^\s+jobs?\b/i,
  /^\s+staff\b/i,
  /^\s+costs?\b/i,
];

export type GapCore = {
  before: string;
  after: string;
  answer: string;
};

export function isGapSuitableForTyping(
  gap: GapCore,
  card?: Flashcard,
): boolean {
  const before = gap.before.trim();
  const after = gap.after.trim();
  const answer = gap.answer.trim();
  if (!before && !after) return false;
  if (!answer) return false;

  if (OPEN_ENDED_BEFORE.some((re) => re.test(before))) {
    return false;
  }

  if (
    STRONG_TYPING_BEFORE.some((re) => re.test(before)) &&
    STRONG_TYPING_AFTER.some((re) => re.test(after))
  ) {
    return true;
  }

  if (STRONG_TYPING_BEFORE.some((re) => re.test(before))) {
    return true;
  }

  const answerWords = answer.split(/\s+/).filter(Boolean);
  if (answerWords.length >= 2 && /\bup|down|off|out\b/i.test(answer)) {
    return !OPEN_ENDED_BEFORE.some((re) => re.test(before));
  }

  const surround = { before, after };
  const categoryAlts = pickPassageCategoryDistractors(
    sanitizeMcOptionLabel(answer),
    surround,
    5,
  );
  if (categoryAlts.length >= 3) {
    return false;
  }

  if (card) {
    const def = (card.definition ?? "").toLowerCase();
    const ctx = `${before} ${after}`.toLowerCase();
    const answerKey = answer.toLowerCase();
    if (def && !def.includes(answerKey.split(/\s+/)[0]!) && categoryAlts.length >= 2) {
      return false;
    }
  }

  return answerWords.length <= 2 && categoryAlts.length < 2;
}

/** Practice: typed gap only when constrained; otherwise same-field MC. */
export function prepareGapForPractice(
  gap: AiGapQuestion,
  card: Flashcard,
): AiGapQuestion | null {
  const before = gap.before ?? "";
  const after = gap.after ?? "";
  const answer = gapExpectedAnswer(gap, card);
  if (!answer.trim()) return null;

  const core: GapCore = { before, after, answer };

  if (isGapSuitableForTyping(core, card)) {
    return stripGapMcOptions({
      ...gap,
      before,
      after,
      answer: sanitizeMcOptionLabel(answer),
      prompt: "Type the missing word or phrase:",
    });
  }

  const correct = sanitizeMcOptionLabel(answer);
  const distractors = pickPassageCategoryDistractors(correct, {
    before,
    after,
  });
  if (distractors.length < 2) {
    return stripGapMcOptions({
      ...gap,
      before,
      after,
      answer: correct,
      prompt: "Type the missing word or phrase:",
    });
  }

  const { options, correctId } = rebuildLemmaMcOptions(
    correct,
    card.id,
    distractors,
    "gap-d",
  );

  return {
    type: "gap",
    prompt: "Which word fits the blank?",
    before,
    after,
    answer: correct,
    options,
    correctId,
  };
}

export function gapUsesTypingInput(
  gap: Pick<AiGapQuestion, "options"> | null | undefined,
): boolean {
  return (gap?.options?.length ?? 0) < 2;
}

export function firstTypingHint(answer: string): string | null {
  const word = sanitizeMcOptionLabel(answer).split(/\s+/)[0]?.trim();
  if (!word || word.length < 2) return null;
  return word[0]!.toUpperCase();
}

export function secondTypingHint(card: Flashcard): string | null {
  const d = (card.definition ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!d) return null;
  const first = d.split(/[.;]/)[0]?.trim();
  if (!first || first.length < 8) return null;
  return first.length > 72 ? `${first.slice(0, 71)}…` : first;
}
