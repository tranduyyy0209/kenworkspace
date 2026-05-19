import type {
  AiCardQuiz,
  AiContextQuestion,
  AiGapQuestion,
  AiPassageClozeQuestion,
  AiQuizOption,
  AiSentencePickQuestion,
  PassageClozeBlank,
} from "@/lib/flashcard-quiz-ai";
import type { Flashcard } from "@/lib/flashcard-storage";
import { cardLemma } from "@/lib/flashcard-quiz";
import { lookupExternalGlossForLemma } from "@/lib/flashcard-quiz-external-pool";

const GENERIC_PASSAGE_EXPL =
  /fits this gap in the passage|does not fit this gap in context|wrong sense or collocation/i;

function plainDef(html: string, max = 120): string {
  const d = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!d) return "";
  if (d.length <= max) return d;
  return `${d.slice(0, max - 1)}…`;
}

function normalizeLemmaKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncate(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function glossForLemma(label: string, pool: Flashcard[]): string | null {
  const key = normalizeLemmaKey(label);
  if (!key) return null;

  for (const c of pool) {
    const lemma = normalizeLemmaKey(cardLemma(c));
    if (lemma === key || key === normalizeLemmaKey(c.word)) {
      const g = plainDef(c.definition ?? "", 100);
      if (g) return g;
    }
  }
  return lookupExternalGlossForLemma(label);
}

function fillPassageBlank(
  passage: string,
  blankId: string,
  word: string,
): string {
  return passage
    .replace(new RegExp(`\\{\\{${blankId}\\}\\}`, "g"), word)
    .replace(/\s+/g, " ")
    .trim();
}

function textBeforeBlank(passage: string, blankId: string): string {
  const marker = `{{${blankId}}}`;
  const idx = passage.indexOf(marker);
  if (idx < 0) return passage;
  return passage.slice(0, idx).replace(/\s+/g, " ").trim();
}

function explainPassageCorrect(
  passage: string,
  blankId: string,
  word: string,
  card: Flashcard,
): string {
  const filled = fillPassageBlank(passage, blankId, word);
  const before = textBeforeBlank(passage, blankId);

  if (/\bout of all\s*$/i.test(before) || /\bbeyond all\s*$/i.test(before)) {
    return truncate(
      `“Out of all ${word}” = the place had changed so much it was almost unrecognizable. Here: “${filled}”`,
      200,
    );
  }

  const cardLemmaKey = normalizeLemmaKey(cardLemma(card));
  if (normalizeLemmaKey(word) === cardLemmaKey) {
    const def = plainDef(card.definition ?? "", 80);
    if (def) {
      return truncate(
        `With “${word}” in the blank, the line means: “${filled}” (${def}).`,
        200,
      );
    }
  }

  return truncate(
    `With “${word}” in the blank, the sentence means: “${filled}”`,
    200,
  );
}

function explainPassageWrong(label: string, pool: Flashcard[]): string {
  const gloss = glossForLemma(label, pool);
  if (gloss) {
    return truncate(
      `“${label}” means: ${gloss}. That is not what this blank needs in this sentence.`,
      180,
    );
  }
  return truncate(
    `“${label}” does not complete the idiom or meaning of this sentence.`,
    120,
  );
}

function explainPassageOption(
  opt: AiQuizOption,
  blank: PassageClozeBlank,
  passage: string,
  card: Flashcard,
  pool: Flashcard[],
): string {
  if (opt.explanation?.trim() && !GENERIC_PASSAGE_EXPL.test(opt.explanation)) {
    return opt.explanation.trim();
  }
  if (opt.id === blank.correctId) {
    return explainPassageCorrect(passage, blank.id, opt.label.trim(), card);
  }
  return explainPassageWrong(opt.label.trim(), pool);
}

function explainContextOption(
  opt: AiQuizOption,
  correctId: string,
  pool: Flashcard[],
): string {
  if (opt.explanation?.trim() && !GENERIC_PASSAGE_EXPL.test(opt.explanation)) {
    return opt.explanation.trim();
  }
  if (opt.id === correctId) {
    return truncate(
      `This is the right sense for the highlighted phrase in this sentence.`,
      120,
    );
  }
  const gloss = glossForLemma(opt.label, pool);
  if (gloss) {
    return truncate(`This option means: ${gloss}. Not the meaning here.`, 140);
  }
  return "This meaning does not match the highlighted phrase in this sentence.";
}

function explainSentenceOption(
  opt: AiQuizOption,
  correctId: string,
  lemma: string,
): string {
  if (opt.explanation?.trim()) return opt.explanation.trim();
  if (opt.id === correctId) {
    return truncate(
      `This sentence uses “${lemma}” with correct grammar and natural meaning.`,
      140,
    );
  }
  return truncate(
    `This sentence misuses “${lemma}” (wrong grammar, collocation, or sense).`,
    120,
  );
}

function explainGapOption(
  opt: AiQuizOption,
  correctId: string,
  answer: string,
  before: string,
  after: string,
  pool: Flashcard[],
): string {
  if (opt.explanation?.trim() && !GENERIC_PASSAGE_EXPL.test(opt.explanation)) {
    return opt.explanation.trim();
  }
  if (opt.id === correctId) {
    const filled = `${before}${answer}${after}`.replace(/\s+/g, " ").trim();
    return truncate(`Correct — the sentence reads: “${filled}”`, 160);
  }
  const gloss = glossForLemma(opt.label, pool);
  if (gloss) {
    return truncate(`“${opt.label}” means: ${gloss}. It does not fit this blank.`, 140);
  }
  return `“${opt.label}” does not fit the grammar or meaning of this sentence.`;
}

function enrichMcBlock<T extends { options: AiQuizOption[]; correctId: string }>(
  block: T,
  explain: (opt: AiQuizOption) => string,
): T {
  return {
    ...block,
    options: block.options.map((opt) => ({
      ...opt,
      explanation: explain(opt),
    })),
  };
}

function enrichPassage(
  block: AiPassageClozeQuestion,
  card: Flashcard,
  pool: Flashcard[],
): AiPassageClozeQuestion {
  return {
    ...block,
    blanks: block.blanks.map((blank) =>
      enrichMcBlock(blank, (opt) =>
        explainPassageOption(opt, blank, block.passage, card, pool),
      ),
    ),
  };
}

/** Meaningful feedback: wrong = word gloss; passage correct = sentence meaning with blank filled. */
export function enrichQuizOptionExplanations(
  quiz: AiCardQuiz,
  card: Flashcard,
  pool: Flashcard[] = [],
): AiCardQuiz {
  const lemma = cardLemma(card);
  const gapBefore = quiz.gap?.before ?? "";
  const gapAfter = quiz.gap?.after ?? "";

  const context: AiContextQuestion | null = quiz.context
    ? enrichMcBlock(quiz.context, (opt) =>
        explainContextOption(opt, quiz.context!.correctId, pool),
      )
    : null;

  const sentence: AiSentencePickQuestion | null = quiz.sentence
    ? enrichMcBlock(quiz.sentence, (opt) =>
        explainSentenceOption(opt, quiz.sentence!.correctId, lemma),
      )
    : null;

  const gap: AiGapQuestion | null =
    quiz.gap && quiz.gap.options.length > 0
      ? enrichMcBlock(quiz.gap, (opt) =>
          explainGapOption(
            opt,
            quiz.gap!.correctId,
            quiz.gap!.answer,
            gapBefore,
            gapAfter,
            pool,
          ),
        )
      : quiz.gap;

  const passage = quiz.passage
    ? enrichPassage(quiz.passage, card, pool)
    : null;

  return { context, sentence, gap, order: quiz.order, passage };
}
