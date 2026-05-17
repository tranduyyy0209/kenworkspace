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
import { ensureGapMcOptions } from "@/lib/flashcard-gap-mc";
import {
  buildContextMeaningMc,
  buildGapMcQuestion,
  buildSentencePickMc,
  cardLemma,
  examplePlainText,
} from "@/lib/flashcard-quiz";

function ruleBasedQuiz(card: Flashcard, pool: Flashcard[]): AiCardQuiz {
  const ctx = buildContextMeaningMc(card, pool);
  const sent = buildSentencePickMc(card, pool);
  const gapMc = buildGapMcQuestion(card, pool);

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
    gap: gapMc
      ? {
          type: "gap",
          prompt: "Which phrase fits the blank?",
          before: gapMc.before,
          after: gapMc.after,
          answer:
            gapMc.options.find((o) => o.id === gapMc.correctId)?.label ?? "",
          options: gapMc.options.map((o) => ({ id: o.id, label: o.label })),
          correctId: gapMc.correctId,
        }
      : null,
  };
  return ensureGapMcOptions(card, pool, raw);
}

function withGapMc(card: Flashcard, pool: Flashcard[], quiz: AiCardQuiz): AiCardQuiz {
  return ensureGapMcOptions(card, pool, quiz);
}

function hasAnyQuestion(quiz: AiCardQuiz): boolean {
  return Boolean(quiz.context || quiz.sentence || quiz.gap);
}

export async function fetchCardQuiz(
  card: Flashcard,
  pool: Flashcard[],
): Promise<{ quiz: AiCardQuiz; source: "ai" | "cache" | "fallback" }> {
  const contentKey = cardQuizContentKey({
    word: card.word,
    definition: card.definition,
    example: card.example,
  });

  const cached = getCachedAiQuiz(card.id, contentKey);
  if (cached && hasAnyQuestion(cached)) {
    return { quiz: withGapMc(card, pool, cached), source: "cache" };
  }

  const others = pool
    .filter((c) => c.id !== card.id)
    .slice(0, 8)
    .map((c) => ({
      word: cardLemma(c),
      definition: (c.definition || "").replace(/<[^>]+>/g, " ").slice(0, 200),
    }));

  try {
    const res = await authFetch("/api/flashcards/generate-quiz", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        card: {
          word: card.word,
          definition: card.definition,
          example: examplePlainText(card.example) || card.example,
          partOfSpeech: card.partOfSpeech,
        },
        poolHints: others,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as { quiz?: AiCardQuiz };
      if (data.quiz && hasAnyQuestion(data.quiz)) {
        const quiz = withGapMc(card, pool, data.quiz);
        setCachedAiQuiz(card.id, contentKey, quiz);
        return { quiz, source: "ai" };
      }
    }
  } catch {
    /* fallback */
  }

  return { quiz: ruleBasedQuiz(card, pool), source: "fallback" };
}
