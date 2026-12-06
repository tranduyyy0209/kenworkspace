import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { KindleEpubArticle } from "@/lib/guardian-kindle-epub";
import { fetchEngooArticlesForKindleEpub } from "@/lib/engoo-kindle-epub";
import { htmlFragmentToArticleParagraphs } from "@/lib/guardian-engoo-tutor-payload";
import { loadStory } from "@/lib/bongda/client-cache";
import { vnexpressClient } from "@/lib/vnexpress/client";
import {
  fetchGuardianArticlesForKindleEpub,
} from "@/lib/guardian-kindle-epub";

export type NewsKindleBasketEntry =
  | { kind: "engoo"; masterId: string }
  | { kind: "guardian"; item: GuardianListItem }
  | { kind: "bongda"; url: string; title: string }
  | { kind: "vnexpress"; url: string; title: string };

export function basketEntryKey(e: NewsKindleBasketEntry): string {
  switch (e.kind) {
    case "engoo":
      return `engoo:${e.masterId}`;
    case "guardian":
      return `guardian:${e.item.id}`;
    case "bongda":
      return `bongda:${e.url}`;
    case "vnexpress":
      return `vnexpress:${e.url}`;
  }
}

/** English text of a bongda.com.vn story (null when it cannot be loaded or translated). */
async function fetchBongdaArticleForKindleEpub(e: { url: string; title: string }): Promise<KindleEpubArticle | null> {
  try {
    const d = await loadStory(e.url);
    if (!d || !d.html || d.translated === false) return null;
    const paragraphs = htmlFragmentToArticleParagraphs(d.html);
    return { title: d.title || e.title, paragraphs, bodyHtml: d.html, sourceUrl: e.url };
  } catch {
    return null;
  }
}

/** English text of a vnexpress.net story (null when it cannot be loaded or translated). */
async function fetchVnexpressArticleForKindleEpub(e: { url: string; title: string }): Promise<KindleEpubArticle | null> {
  try {
    const d = await vnexpressClient.loadStory(e.url);
    if (!d || !d.html || d.translated === false) return null;
    const paragraphs = htmlFragmentToArticleParagraphs(d.html);
    return { title: d.title || e.title, paragraphs, bodyHtml: d.html, sourceUrl: e.url };
  } catch {
    return null;
  }
}

/**
 * Successful chapters only, in basket order (skipped entries omitted).
 * Sequential fetch keeps load predictable.
 */
export type KindleBasketFetchedChapter = {
  article: KindleEpubArticle;
  source: NewsKindleBasketEntry["kind"];
};

/** Per-entry fetch in basket order; failed/skipped entries omitted. */
export async function fetchArticlesForBasketEntriesDetailed(
  entries: NewsKindleBasketEntry[],
): Promise<KindleBasketFetchedChapter[]> {
  const out: KindleBasketFetchedChapter[] = [];
  for (const e of entries) {
    if (e.kind === "engoo") {
      const arr = await fetchEngooArticlesForKindleEpub([e.masterId], 1, 1);
      const first = arr[0];
      if (first) out.push({ article: first, source: "engoo" });
    } else if (e.kind === "vnexpress") {
      const article = await fetchVnexpressArticleForKindleEpub(e);
      if (article) out.push({ article, source: "vnexpress" });
    } else if (e.kind === "bongda") {
      const article = await fetchBongdaArticleForKindleEpub(e);
      if (article) out.push({ article, source: "bongda" });
    } else {
      const arr = await fetchGuardianArticlesForKindleEpub([e.item], 1, 1);
      const first = arr[0];
      if (first) out.push({ article: first, source: "guardian" });
    }
  }
  return out;
}

/** Chapters for EPUB build (same order as detailed helper). */
export async function fetchArticlesForBasketEntries(
  entries: NewsKindleBasketEntry[],
): Promise<KindleEpubArticle[]> {
  const rows = await fetchArticlesForBasketEntriesDetailed(entries);
  return rows.map((r) => r.article);
}
