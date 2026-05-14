import { dailyNewsHubHref } from "@/lib/daily-news-hub-src";
import type { KindleExportHistorySource } from "@/lib/kindle-export-history";

/** Where "Back" from the reader returns after opening from export history. */
export function kindleExportHistoryReturnTo(): string {
  return dailyNewsHubHref("exports");
}

/**
 * Map stored external/source URLs to in-app reader routes (same contract as hub cards).
 */
export function kindleExportItemReaderHref(input: {
  url: string;
  source: KindleExportHistorySource;
  title: string;
}): string {
  const returnTo = kindleExportHistoryReturnTo();
  const { url, source, title } = input;
  switch (source) {
    case "guardian":
      return `/news/guardian/read?url=${encodeURIComponent(url)}&returnTo=${encodeURIComponent(returnTo)}`;
    case "hbr": {
      const parts = [
        `src=hbr`,
        `url=${encodeURIComponent(url)}`,
        `returnTo=${encodeURIComponent(returnTo)}`,
        `title=${encodeURIComponent(title)}`,
      ];
      return `/news/read?${parts.join("&")}`;
    }
    default: {
      // Engoo Kindle chapters store `${origin}/news/{masterId}` (see engoo-kindle-epub).
      try {
        const u = new URL(url);
        if (u.pathname.startsWith("/news/")) {
          return `${u.pathname}${u.search}`;
        }
      } catch {
        /* relative */
      }
      if (url.startsWith("/news/")) return url;
      return url;
    }
  }
}
