import { authFetch } from "@/lib/auth-context";
import type { Flashcard } from "@/lib/flashcard-storage";
import {
  cardQuizContentKey,
  type AiCardQuiz,
} from "@/lib/flashcard-quiz-ai";
import {
  getCachedAiQuiz,
  setCachedAiQuiz,
} from "@/lib/flashcard-quiz-cache";
import { flashcardQuizWordLabel } from "@/lib/flashcard-display";
import {
  buildContextMeaningMc,
  buildGapQuestion,
  buildSentencePickMc,
  cardLemma,
  examplePlainText,
  sanitizeSentencePickLabels,
} from "@/lib/flashcard-quiz";
import { externalizeQuizDistractors } from "@/lib/flashcard-quiz-external-pool";
import { enrichQuizOptionExplanations } from "@/lib/flashcard-quiz-explanations";
import { buildOrderQuestion } from "@/lib/flashcard-quiz-order";
import { buildPassageCloze } from "@/lib/flashcard-quiz-passage";
import { isValidAiPassageBlock } from "@/lib/flashcard-passage-validate";
import { quizHasAnyStep } from "@/lib/flashcard-quiz-practice";
import { shuffleQuizMcOptions } from "@/lib/flashcard-quiz-present";
import {
  isValidOrderQuestion,
  isValidSentencePickQuestion,
} from "@/lib/flashcard-quiz-validate";

export type FlashcardQuizSource = "ai" | "cache" | "fallback";

export type FetchCardQuizOptions = {
  /** Practice sessions: skip localStorage cache so each round gets new AI content. */
  fresh?: boolean;
  /** Passed to the API to vary wording between sessions. */
  sessionKey?: string;
};

function ruleBasedQuiz(card: Flashcard, pool: Flashcard[]): AiCardQuiz {
  const ctx = buildContextMeaningMc(card, pool);
  const sent = buildSentencePickMc(card, pool);
  const gapBase = buildGapQuestion(card);
  const order = buildOrderQuestion(card, pool);
  const passage = buildPassageCloze(card, pool);

  const raw: AiCardQuiz = {
    context: ctx
      ? {
          type: "context",
          prompt: "What does this word mean in this sentence?",
          sentence: ctx.contextSentence.replace(/\[|\]/g, ""),
          highlight: ctx.lemma,
          options: ctx.options,
          correctId: ctx.correctId,
        }
      : null,
    sentence: sent
      ? {
          type: "sentence",
          prompt: "Which sentence uses this word correctly?",
          lemma: sent.lemma,
          options: sent.options,
          correctId: sent.correctId,
        }
      : null,
    gap: gapBase
      ? {
          type: "gap",
          prompt: "Type the missing phrase:",
          before: gapBase.before,
          after: gapBase.after,
          answer: gapBase.answer,
          options: [],
          correctId: "",
        }
      : null,
    order,
    passage,
  };
  return enrichQuizOptionExplanations(
    shuffleQuizMcOptions(externalizeQuizDistractors(raw, card, pool)),
    card,
    pool,
  );
}

function normalizeQuiz(quiz: AiCardQuiz): AiCardQuiz {
  return {
    context: quiz.context ?? null,
    sentence: quiz.sentence ?? null,
    gap: quiz.gap ?? null,
    order: quiz.order ?? null,
    passage: quiz.passage ?? null,
  };
}

function resolvePassage(
  card: Flashcard,
  pool: Flashcard[],
  passage: AiCardQuiz["passage"],
): AiCardQuiz["passage"] {
  if (isValidAiPassageBlock(passage, card)) return passage;
  return buildPassageCloze(card, pool);
}

function resolveSentence(
  card: Flashcard,
  pool: Flashcard[],
  sentence: AiCardQuiz["sentence"],
): AiCardQuiz["sentence"] {
  if (isValidSentencePickQuestion(sentence)) {
    return {
      ...sentence,
      lemma: flashcardQuizWordLabel(card.word, card.partOfSpeech),
      options: sanitizeSentencePickLabels(sentence.options, card),
    };
  }
  const built = buildSentencePickMc(card, pool);
  if (built) {
    return {
      type: "sentence",
      prompt: "Which sentence uses this word correctly?",
      lemma: built.lemma,
      options: built.options,
      correctId: built.correctId,
    };
  }
  return null;
}

function resolveOrder(
  card: Flashcard,
  pool: Flashcard[],
  order: AiCardQuiz["order"],
): AiCardQuiz["order"] {
  if (isValidOrderQuestion(order)) return order;
  return buildOrderQuestion(card, pool) ?? order ?? null;
}

function finalizeQuiz(
  card: Flashcard,
  pool: Flashcard[],
  quiz: AiCardQuiz,
  source: FlashcardQuizSource,
): AiCardQuiz {
  const base = normalizeQuiz(quiz);
  const withFallbacks: AiCardQuiz = {
    ...base,
    sentence: resolveSentence(card, pool, base.sentence),
    order: resolveOrder(card, pool, base.order),
    passage: resolvePassage(card, pool, base.passage),
    gap:
      base.gap ??
      (() => {
        const g = buildGapQuestion(card);
        if (!g) return null;
        return {
          type: "gap" as const,
          prompt: "Type the missing phrase:",
          before: g.before,
          after: g.after,
          answer: g.answer,
          options: [],
          correctId: "",
        };
      })(),
  };
  return enrichQuizOptionExplanations(
    shuffleQuizMcOptions(
      externalizeQuizDistractors(withFallbacks, card, pool),
    ),
    card,
    pool,
  );
}

function buildQuizPayload(
  card: Flashcard,
  pool: Flashcard[],
  sessionKey?: string,
  passageOnly?: boolean,
) {
  const topicHints = pool
    .filter((c) => c.id !== card.id)
    .slice(0, 24)
    .map((c) => ({
      word: cardLemma(c),
      definition: (c.definition || "").replace(/<[^>]+>/g, " ").slice(0, 120),
    }));

  return {
    card: {
      word: card.word,
      definition: card.definition,
      example: examplePlainText(card.example) || card.example,
      partOfSpeech: card.partOfSpeech,
    },
    poolHints: topicHints,
    sessionKey: sessionKey?.trim() || undefined,
    passageOnly: passageOnly === true ? true : undefined,
  };
}

async function postGenerateQuiz(
  payload: ReturnType<typeof buildQuizPayload>,
): Promise<AiCardQuiz | null> {
  const res = await authFetch("/api/flashcards/generate-quiz", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { quiz?: AiCardQuiz };
  if (!data.quiz || !quizHasAnyStep(data.quiz)) return null;
  return data.quiz;
}

async function requestAiQuiz(
  card: Flashcard,
  pool: Flashcard[],
  sessionKey?: string,
): Promise<AiCardQuiz | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const quiz = await postGenerateQuiz(
        buildQuizPayload(card, pool, sessionKey),
      );
      if (!quiz) continue;

      if (isValidAiPassageBlock(quiz.passage, card)) return quiz;

      const passageOnly = await postGenerateQuiz(
        buildQuizPayload(card, pool, sessionKey, true),
      );
      if (
        passageOnly?.passage &&
        isValidAiPassageBlock(passageOnly.passage, card)
      ) {
        return { ...quiz, passage: passageOnly.passage };
      }
      return quiz;
    } catch {
      /* retry */
    }
  }
  return null;
}

export async function fetchCardQuiz(
  card: Flashcard,
  pool: Flashcard[],
  options?: FetchCardQuizOptions,
): Promise<{ quiz: AiCardQuiz; source: FlashcardQuizSource }> {
  const fresh = options?.fresh === true;
  const contentKey = cardQuizContentKey({
    word: card.word,
    definition: card.definition,
    example: card.example,
    partOfSpeech: card.partOfSpeech,
  });

  if (!fresh) {
    const cached = getCachedAiQuiz(card.id, contentKey);
    if (cached && quizHasAnyStep(cached)) {
      return {
        quiz: finalizeQuiz(card, pool, cached, "cache"),
        source: "cache",
      };
    }
  }

  const aiQuiz = await requestAiQuiz(card, pool, options?.sessionKey);
  if (aiQuiz) {
    const quiz = finalizeQuiz(card, pool, aiQuiz, "ai");
    if (!fresh) {
      setCachedAiQuiz(card.id, contentKey, quiz);
    }
    return { quiz, source: "ai" };
  }

  return {
    quiz: finalizeQuiz(card, pool, ruleBasedQuiz(card, pool), "fallback"),
    source: "fallback",
  };
}
