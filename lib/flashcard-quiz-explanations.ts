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
import {
  aiExplanationToFeedback,
  blankSurround,
  buildPassageCorrectFeedback,
  buildPassageWrongFeedback,
  buildSentenceWrongFeedback,
  externalizeWrongExplanation,
  inferContextClue,
  isGenericContextExplanation,
  isGenericSentenceExplanation,
  isVerbosePassageExplanation,
} from "@/lib/flashcard-quiz-feedback";
import { ensureEnglishContextOptions } from "@/lib/flashcard-context-options-en";
import { formatContextQuizOptionLabel } from "@/lib/flashcard-context-gloss";
import { lookupExternalGlossForLemma } from "@/lib/flashcard-quiz-external-pool";

const GENERIC_PASSAGE_EXPL =
  /fits this gap in the passage|does not fit this gap in context|wrong sense or collocation|not what this blank needs|does not fit this blank|not the meaning here|does not complete the idiom|doesn't fit what this sentence|doesn't match what you do|sounds right in this sentence/i;

function plainDef(html: string, max = 120): string {
  const d = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  if (!d) return "";
  if (d.length <= max) return d;
  return `${d.slice(0, max - 1)}…`;
}

function truncate(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function glossForLemma(label: string, pool: Flashcard[]): string | null {
  const key = label
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!key) return null;

  for (const c of pool) {
    const lemma = cardLemma(c)
      .toLowerCase()
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .trim();
    if (lemma === key || key === c.word.toLowerCase().trim()) {
      const g = plainDef(c.definition ?? "", 100);
      if (g) return g;
    }
  }
  return lookupExternalGlossForLemma(label);
}

function applyPassageFeedback(
  opt: AiQuizOption,
  blank: PassageClozeBlank,
  passage: string,
  card: Flashcard,
  pool: Flashcard[],
): AiQuizOption {
  const isCorrect = opt.id === blank.correctId;
  const fromAi = opt.explanation?.trim()
    ? aiExplanationToFeedback(
        opt.explanation,
        opt.explanationDetail,
        isCorrect ? undefined : opt.reasonType,
        isCorrect ? undefined : opt.label,
      )
    : null;

  if (
    fromAi &&
    !GENERIC_PASSAGE_EXPL.test(fromAi.summary) &&
    !isVerbosePassageExplanation(fromAi.summary)
  ) {
    return {
      ...opt,
      feedbackGloss: undefined,
      explanation: fromAi.summary,
      explanationDetail: undefined,
      reasonType: isCorrect ? undefined : fromAi.reasonType,
    };
  }

  const { before, after } = blankSurround(passage, blank.id);
  const fb = isCorrect
    ? buildPassageCorrectFeedback(opt.label.trim(), before, after, card)
    : buildPassageWrongFeedback(opt.label.trim(), before, after, pool, card);

  return {
    ...opt,
    feedbackGloss: undefined,
    explanation: fb.summary,
    explanationDetail: undefined,
    reasonType: fb.reasonType,
  };
}

function applyContextFeedback(
  opt: AiQuizOption,
  block: AiContextQuestion,
): AiQuizOption {
  const isCorrect = opt.id === block.correctId;
  const clear = {
    feedbackGloss: undefined,
    explanation: undefined,
    explanationDetail: undefined,
    reasonType: undefined,
  };

  if (!isCorrect) return { ...opt, ...clear };

  const fromAi = opt.explanation?.trim()
    ? aiExplanationToFeedback(opt.explanation, undefined, undefined)
    : null;

  if (fromAi && !isGenericContextExplanation(fromAi.summary)) {
    return { ...opt, ...clear, explanation: fromAi.summary };
  }

  return { ...opt, ...clear };
}

function applySentenceFeedback(
  opt: AiQuizOption,
  block: AiSentencePickQuestion,
  card: Flashcard,
): AiQuizOption {
  const isCorrect = opt.id === block.correctId;
  const fromAi = opt.explanation?.trim()
    ? aiExplanationToFeedback(
        opt.explanation,
        opt.explanationDetail,
        isCorrect ? undefined : opt.reasonType,
        isCorrect ? undefined : opt.label,
      )
    : null;

  const aiOk =
    !isCorrect &&
    fromAi &&
    !isGenericSentenceExplanation(fromAi.summary) &&
    !isVerbosePassageExplanation(fromAi.summary);

  if (aiOk) {
    return {
      ...opt,
      feedbackGloss: undefined,
      explanation: fromAi.summary,
      explanationDetail: fromAi.detail ?? opt.explanationDetail,
      microTip: undefined,
      wrongHighlight: undefined,
      reasonType: fromAi.reasonType ?? opt.reasonType,
    };
  }

  if (isCorrect) {
    return {
      ...opt,
      feedbackGloss: undefined,
      explanation: undefined,
      explanationDetail: undefined,
      microTip: undefined,
      wrongHighlight: undefined,
      reasonType: undefined,
    };
  }

  const fb = buildSentenceWrongFeedback(
    opt.label,
    block.lemma,
    card,
    opt.reasonType,
  );
  return {
    ...opt,
    feedbackGloss: undefined,
    explanation: externalizeWrongExplanation(fb.summary, opt.label),
    explanationDetail: fb.detail,
    microTip: undefined,
    wrongHighlight: undefined,
    reasonType: fb.reasonType,
  };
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
    const tail = after.trim().split(/\s+/).slice(0, 4).join(" ");
    if (tail) {
      return truncate(`“${answer}” fits naturally with “${tail}…”.`, 100);
    }
    return truncate(`Correct — fits this blank.`, 80);
  }
  const gloss = glossForLemma(opt.label, pool);
  if (gloss) {
    return truncate(`Wrong fit — not this sense in context.`, 90);
  }
  return `Wrong sense or collocation for this gap.`;
}

function enrichMcBlock<T extends { options: AiQuizOption[]; correctId: string }>(
  block: T,
  explain: (opt: AiQuizOption) => AiQuizOption | string,
): T {
  return {
    ...block,
    options: block.options.map((opt) => {
      const out = explain(opt);
      if (typeof out === "string") {
        return { ...opt, explanation: out };
      }
      return out;
    }),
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
        applyPassageFeedback(opt, blank, block.passage, card, pool),
      ),
    ),
  };
}

function enrichContext(
  block: AiContextQuestion,
  card: Flashcard,
): AiContextQuestion {
  const highlight =
    block.highlight?.trim() ||
    cardLemma(card).replace(/\s*\([^)]*\)\s*/g, "").trim();
  const contextClue =
    block.contextClue?.trim() ||
    inferContextClue(block.sentence, highlight);

  return {
    ...block,
    contextClue,
    ...ensureEnglishContextOptions({
      ...block,
      options: block.options.map((opt) =>
        applyContextFeedback(
          { ...opt, label: formatContextQuizOptionLabel(opt.label) },
          block,
        ),
      ),
    }),
  };
}

/** Short, semantic feedback — discrimination, not dictionary walls. */
export function enrichQuizOptionExplanations(
  quiz: AiCardQuiz,
  card: Flashcard,
  pool: Flashcard[] = [],
): AiCardQuiz {
  const gapBefore = quiz.gap?.before ?? "";
  const gapAfter = quiz.gap?.after ?? "";

  const context: AiContextQuestion | null = quiz.context
    ? enrichContext(quiz.context, card)
    : null;

  const sentence: AiSentencePickQuestion | null = quiz.sentence
    ? enrichMcBlock(quiz.sentence, (opt) =>
        applySentenceFeedback(opt, quiz.sentence!, card),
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
