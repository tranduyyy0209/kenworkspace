import type { AiCardQuiz } from "@/lib/flashcard-quiz-ai";

const CACHE_KEY = "flashcard_ai_quiz_v1";

type CacheEntry = {
  contentKey: string;
  quiz: AiCardQuiz;
  cachedAt: string;
};

function readAll(): Record<string, CacheEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, CacheEntry>;
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, CacheEntry>): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(CACHE_KEY, JSON.stringify(map));
}

export function getCachedAiQuiz(
  cardId: string,
  contentKey: string,
): AiCardQuiz | null {
  const entry = readAll()[cardId];
  if (!entry || entry.contentKey !== contentKey) return null;
  return entry.quiz;
}

export function setCachedAiQuiz(
  cardId: string,
  contentKey: string,
  quiz: AiCardQuiz,
): void {
  const map = readAll();
  map[cardId] = {
    contentKey,
    quiz,
    cachedAt: new Date().toISOString(),
  };
  const ids = Object.keys(map);
  if (ids.length > 120) {
    const sorted = ids
      .map((id) => ({ id, at: map[id]!.cachedAt }))
      .sort((a, b) => a.at.localeCompare(b.at));
    for (let i = 0; i < sorted.length - 100; i += 1) {
      delete map[sorted[i]!.id];
    }
  }
  writeAll(map);
}
