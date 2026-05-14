import type { EngooArticlePayload } from "@/lib/engoo-types";
import {
  type KindleEpubArticle,
  KINDLE_EPUB_MAX_ARTICLES,
} from "@/lib/guardian-kindle-epub";

export function engooPayloadToKindleArticle(
  payload: EngooArticlePayload,
  sourceUrl: string,
): KindleEpubArticle {
  let paragraphs = payload.articleParagraphs.filter((p) => p.trim().length > 0);
  if (paragraphs.length === 0 && payload.article.trim()) {
    paragraphs = payload.article
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
  }
  if (paragraphs.length === 0) {
    paragraphs = ["(No article text.)"];
  }
  return {
    title: payload.title.trim() || "Untitled",
    paragraphs,
    bodyHtml: "",
    sourceUrl,
  };
}

/** Fetch full Engoo lesson payloads and map to EPUB chapters (bounded concurrency). */
export async function fetchEngooArticlesForKindleEpub(
  masterIds: string[],
  concurrency = 3,
  maxArticles: number = KINDLE_EPUB_MAX_ARTICLES,
): Promise<KindleEpubArticle[]> {
  const capped = masterIds.slice(0, Math.max(0, maxArticles));
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost";

  const mapOne = async (
    masterId: string,
  ): Promise<KindleEpubArticle | null> => {
    try {
      const res = await fetch(
        `/api/engoo/lesson?masterId=${encodeURIComponent(masterId)}`,
        { credentials: "same-origin" },
      );
      const raw: unknown = await res.json().catch(() => null);
      if (!res.ok || !raw || typeof raw !== "object") return null;
      const o = raw as { error?: string };
      if (typeof o.error === "string") return null;
      const payload = raw as EngooArticlePayload;
      const sourceUrl = `${origin}/news/${encodeURIComponent(masterId)}`;
      return engooPayloadToKindleArticle(payload, sourceUrl);
    } catch {
      return null;
    }
  };

  const out: KindleEpubArticle[] = [];
  for (let i = 0; i < capped.length; i += concurrency) {
    const chunk = capped.slice(i, i + concurrency);
    const part = await Promise.all(chunk.map(mapOne));
    for (const p of part) {
      if (p) out.push(p);
    }
  }
  return out;
}
