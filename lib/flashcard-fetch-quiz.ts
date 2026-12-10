import { alignHighlightToSentence, normalizeQuizSentence } from "@/lib/flashcard-context-highlight";
import { authFetch } from "@/lib/auth-context";
import { flashcardEnglishMeaningOnly } from "@/lib/flashcard-bilingual-meaning";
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
import {
  buildOrderQuestion,
  exampleSentenceForOrder,
  orderCopiesCardExample,
} from "@/lib/flashcard-quiz-order";
import { buildPassageCloze } from "@/lib/flashcard-quiz-passage";
import { isValidAiPassageBlock } from "@/lib/flashcard-passage-validate";
import {
  GENERATE_QUIZ_POOL_HINTS_MAX,
  type GenerateQuizRequestBody,
  resolveGenerateQuizWord,
  sanitizeGenerateQuizRequestBody,
} from "@/lib/flashcard-generate-quiz-body";
import { quizHasAnyStep } from "@/lib/flashcard-quiz-practice";
import {
  prepareInstantPracticeRound,
  shuffleQuizMcOptions,
} from "@/lib/flashcard-quiz-present";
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
  /** One OpenAI call max — skip order/passage follow-up requests (faster rounds). */
  practiceFast?: boolean;
};

export type BuildInstantPracticeQuizOptions = {
  avoidCorrectLabels?: Set<string>;
  oneQuestionPerWord?: boolean;
};

/** Synchronous quiz for practice — shown while AI loads in the background. */
export function buildInstantPracticeQuiz(
  card: Flashcard,
  pool: Flashcard[],
  opts?: BuildInstantPracticeQuizOptions,
): AiCardQuiz {
  let quiz = finalizeQuiz(card, pool, ruleBasedQuiz(card, pool), "fallback", {
    allowStaticOrderFallback: true,
  });
  if (opts?.oneQuestionPerWord) {
    quiz = prepareInstantPracticeRound(
      quiz,
      { avoidCorrectLabels: opts.avoidCorrectLabels ?? null },
      card,
      pool,
    );
  }
  return quiz;
}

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
          sentence: normalizeQuizSentence(ctx.contextSentence.replace(/\[|\]/g, "")),
          highlight: alignHighlightToSentence(
            ctx.contextSentence.replace(/\[|\]/g, ""),
            ctx.lemma,
            ctx.lemma,
          ),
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
  if (
    isValidSentencePickQuestion(sentence, {
      targetWord: card.word,
      partOfSpeech: card.partOfSpeech,
    })
  ) {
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
  opts?: { allowStaticFallback?: boolean },
): AiCardQuiz["order"] {
  const rejectPhrase = exampleSentenceForOrder(card);
  if (isValidOrderQuestion(order, { rejectPhrase })) return order;
  if (opts?.allowStaticFallback === false) return null;
  const fallback = buildOrderQuestion(card, pool);
  if (fallback && isValidOrderQuestion(fallback, { rejectPhrase })) return fallback;
  return order ?? fallback ?? null;
}

function finalizeQuiz(
  card: Flashcard,
  pool: Flashcard[],
  quiz: AiCardQuiz,
  source: FlashcardQuizSource,
  opts?: { allowStaticOrderFallback?: boolean },
): AiCardQuiz {
  const base = normalizeQuiz(quiz);
  const withFallbacks: AiCardQuiz = {
    ...base,
    sentence: resolveSentence(card, pool, base.sentence),
    order: resolveOrder(card, pool, base.order, {
      allowStaticFallback: opts?.allowStaticOrderFallback !== false,
    }),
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
  mode?: "passageOnly" | "orderOnly",
  practiceFast?: boolean,
): GenerateQuizRequestBody {
  const topicHints = pool
    .filter((c) => c.id !== card.id)
    .slice(0, GENERATE_QUIZ_POOL_HINTS_MAX)
    .map((c) => ({
      word: cardLemma(c),
      // English meaning only, cut at a word: cards are often "word: tiếng Việt - English", and a raw
      // 120-char slice sent the AI only the Vietnamese half or an English half cut mid-phrase
      // ("…like phones or"), which it then reused as answer options.
      definition: clipAtWord(
        flashcardEnglishMeaningOnly((c.definition || "").replace(/<[^>]+>/g, " ")),
        200,
      ),
    }));

  const quizWord = resolveGenerateQuizWord(card);
  return sanitizeGenerateQuizRequestBody({
    card: {
      word: quizWord || card.word,
      definition: card.definition,
      example: examplePlainText(card.example) || card.example,
      partOfSpeech: card.partOfSpeech,
      senseSnapshot: card.senseSnapshot,
    },
    poolHints: topicHints,
    sessionKey: sessionKey?.trim() || undefined,
    passageOnly: mode === "passageOnly" ? true : undefined,
    orderOnly: mode === "orderOnly" ? true : undefined,
    practiceFast: practiceFast ? true : undefined,
  }) as GenerateQuizRequestBody;
}

function clipAtWord(text: string, max: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  return s.slice(0, max).replace(/\s+\S*$/, "").trim();
}

function orderNeedsFreshAi(
  card: Flashcard,
  order: AiCardQuiz["order"] | null | undefined,
): boolean {
  if (!order) return true;
  return orderCopiesCardExample(card, order);
}

async function requestFreshOrderBlock(
  card: Flashcard,
  pool: Flashcard[],
  sessionKey?: string,
): Promise<AiCardQuiz["order"] | null> {
  const res = await postGenerateQuiz(
    buildQuizPayload(card, pool, sessionKey, "orderOnly"),
  );
  const order = res?.order ?? null;
  if (!order || orderCopiesCardExample(card, order)) return null;
  return isValidOrderQuestion(order, {
    rejectPhrase: exampleSentenceForOrder(card),
  })
    ? order
    : null;
}

async function postGenerateQuiz(
  payload: ReturnType<typeof buildQuizPayload>,
): Promise<AiCardQuiz | null> {
  const word = payload.card?.word?.trim();
  if (!word) return null;

  const res = await authFetch("/api/flashcards/generate-quiz", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    if (process.env.NODE_ENV !== "production") {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      console.warn(
        `[generate-quiz] ${res.status}${errBody.error ? `: ${errBody.error}` : ""}`,
      );
    }
    return null;
  }
  const data = (await res.json()) as { quiz?: AiCardQuiz };
  if (!data.quiz || !quizHasAnyStep(data.quiz)) return null;
  return data.quiz;
}

async function requestAiQuiz(
  card: Flashcard,
  pool: Flashcard[],
  sessionKey?: string,
  opts?: { fresh?: boolean; practiceFast?: boolean },
): Promise<AiCardQuiz | null> {
  const fast = opts?.practiceFast === true;
  const attempts = fast ? 1 : 2;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const quiz = await postGenerateQuiz(
        buildQuizPayload(card, pool, sessionKey, undefined, fast),
      );
      if (!quiz) continue;

      let merged = quiz;

      if (!fast && opts?.fresh && orderNeedsFreshAi(card, merged.order)) {
        const freshOrder = await requestFreshOrderBlock(
          card,
          pool,
          sessionKey ? `${sessionKey}-ord${attempt}` : undefined,
        );
        if (freshOrder) merged = { ...merged, order: freshOrder };
      }

      if (isValidAiPassageBlock(merged.passage, card)) return merged;
      if (fast) return merged;

      const passageOnly = await postGenerateQuiz(
        buildQuizPayload(card, pool, sessionKey, "passageOnly"),
      );
      if (
        passageOnly?.passage &&
        isValidAiPassageBlock(passageOnly.passage, card)
      ) {
        return { ...merged, passage: passageOnly.passage };
      }
      return merged;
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

  const aiQuiz = await requestAiQuiz(card, pool, options?.sessionKey, {
    fresh,
    practiceFast: options?.practiceFast,
  });
  if (aiQuiz) {
    const quiz = finalizeQuiz(card, pool, aiQuiz, "ai", {
      allowStaticOrderFallback: !fresh,
    });
    if (!fresh) {
      setCachedAiQuiz(card.id, contentKey, quiz);
    }
    return { quiz, source: "ai" };
  }

  if (fresh && options?.practiceFast !== true) {
    const orderOnly = await requestFreshOrderBlock(card, pool, options?.sessionKey);
    if (orderOnly) {
      const quiz = finalizeQuiz(
        card,
        pool,
        { ...ruleBasedQuiz(card, pool), order: orderOnly },
        "ai",
        { allowStaticOrderFallback: false },
      );
      return { quiz, source: "ai" };
    }
  }

  return {
    quiz: finalizeQuiz(card, pool, ruleBasedQuiz(card, pool), "fallback", {
      allowStaticOrderFallback: !fresh,
    }),
    source: "fallback",
  };
}
