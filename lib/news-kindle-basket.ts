import type { RssItem } from "@/app/api/rss/route";
import type { GuardianListItem } from "@/lib/guardian-content-types";
import type { KindleEpubArticle } from "@/lib/guardian-kindle-epub";
import { fetchEngooArticlesForKindleEpub } from "@/lib/engoo-kindle-epub";
import {
  fetchGuardianArticlesForKindleEpub,
} from "@/lib/guardian-kindle-epub";
import { fetchHbrArticlesForKindleEpub } from "@/lib/hbr-kindle-epub";

export type NewsKindleBasketEntry =
  | { kind: "engoo"; masterId: string }
  | { kind: "guardian"; item: GuardianListItem }
  | { kind: "hbr"; item: RssItem };

/** Canonical HBR URL for basket dedupe / selection match (strip hash, trailing slash on path). */
export function normalizeHbrKindleUrl(url: string): string {
  const t = url.trim();
  try {
    const u = new URL(t);
    u.hash = "";
    let path = u.pathname;
    if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
    return `${u.origin}${path}${u.search}`;
  } catch {
    return t;
  }
}

export function basketEntryKey(e: NewsKindleBasketEntry): string {
  switch (e.kind) {
    case "engoo":
      return `engoo:${e.masterId}`;
    case "guardian":
      return `guardian:${e.item.id}`;
    case "hbr":
      return `hbr:${normalizeHbrKindleUrl(e.item.url)}`;
  }
}

/**
 * Fetches chapters in basket order (mixed sources). Sequential to preserve order
 * and keep load predictable for Wayback/HBR.
 */
export async function fetchArticlesForBasketEntries(
  entries: NewsKindleBasketEntry[],
): Promise<KindleEpubArticle[]> {
  const out: KindleEpubArticle[] = [];
  for (const e of entries) {
    if (e.kind === "engoo") {
      const arr = await fetchEngooArticlesForKindleEpub([e.masterId], 1, 1);
      const first = arr[0];
      if (first) out.push(first);
    } else if (e.kind === "guardian") {
      const arr = await fetchGuardianArticlesForKindleEpub([e.item], 1, 1);
      const first = arr[0];
      if (first) out.push(first);
    } else {
      const arr = await fetchHbrArticlesForKindleEpub([e.item], 1, 1);
      const first = arr[0];
      if (first) out.push(first);
    }
  }
  return out;
}
