import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { KindleEpubArticle } from "@/lib/guardian-kindle-epub";
import { fetchEngooArticlesForKindleEpub } from "@/lib/engoo-kindle-epub";
import {
  fetchGuardianArticlesForKindleEpub,
} from "@/lib/guardian-kindle-epub";

export type NewsKindleBasketEntry =
  | { kind: "engoo"; masterId: string }
  | { kind: "guardian"; item: GuardianListItem };

export function basketEntryKey(e: NewsKindleBasketEntry): string {
  switch (e.kind) {
    case "engoo":
      return `engoo:${e.masterId}`;
    case "guardian":
      return `guardian:${e.item.id}`;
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
