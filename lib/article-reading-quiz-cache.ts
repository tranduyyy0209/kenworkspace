import type { ArticleReadingQuiz } from "@/lib/article-reading-quiz-api";

const STORAGE_PREFIX = "article-reading-quiz:v1:";
const TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export type CachedArticleReadingQuiz = ArticleReadingQuiz & {
  cachedAt: number;
};

function storageKey(cacheKey: string): string {
  return `${STORAGE_PREFIX}${cacheKey}`;
}

export function getCachedArticleReadingQuiz(
  cacheKey: string,
): CachedArticleReadingQuiz | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(storageKey(cacheKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedArticleReadingQuiz;
    if (!parsed?.blocks?.length || !parsed.correctAnswers) return null;
    if (Date.now() - (parsed.cachedAt ?? 0) > TTL_MS) {
      sessionStorage.removeItem(storageKey(cacheKey));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedArticleReadingQuiz(
  cacheKey: string,
  quiz: ArticleReadingQuiz,
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const payload: CachedArticleReadingQuiz = {
      ...quiz,
      cachedAt: Date.now(),
    };
    sessionStorage.setItem(storageKey(cacheKey), JSON.stringify(payload));
  } catch {
    /* quota */
  }
}

export function clearCachedArticleReadingQuiz(cacheKey: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(storageKey(cacheKey));
  } catch {
    /* ignore */
  }
}
