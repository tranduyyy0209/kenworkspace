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
import {
  buildContextMeaningMc,
  buildGapQuestion,
  buildSentencePickMc,
  cardLemma,
  examplePlainText,
} from "@/lib/flashcard-quiz";

function ruleBasedQuiz(card: Flashcard, pool: Flashcard[]): AiCardQuiz {
  const ctx = buildContextMeaningMc(card, pool);
  const sent = buildSentencePickMc(card, pool);
  const gapBuilt = buildGapQuestion(card);

  return {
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
    gap: gapBuilt
      ? {
          type: "gap",
          prompt: "Type the missing word:",
          before: gapBuilt.before,
          after: gapBuilt.after,
          answer: gapBuilt.answer,
          options: [],
          correctId: "a",
        }
      : null,
  };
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
    return { quiz: cached, source: "cache" };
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
        setCachedAiQuiz(card.id, contentKey, data.quiz);
        return { quiz: data.quiz, source: "ai" };
      }
    }
  } catch {
    /* fallback */
  }

  const fallback = ruleBasedQuiz(card, pool);
  return { quiz: fallback, source: "fallback" };
}
