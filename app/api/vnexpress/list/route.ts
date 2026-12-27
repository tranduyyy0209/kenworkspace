import { NextResponse } from "next/server";
import { fetchVnexpressLatest, type VnexpressListItem } from "@/lib/vnexpress/source";
import { translateTitles } from "@/lib/bongda/translate";
import { createListCache } from "@/lib/list-cache.server";

export const runtime = "nodejs";
export const maxDuration = 45;

export interface VnexpressListItemEn extends VnexpressListItem {
  titleEn: string;
}

/** Up to 20 per feed (13 feeds); titles translate in a few requests. */
const LIST_SIZE = 260;

/** Titles already translated, so a refresh only translates new stories. */
const titleCache = new Map<string, string>();

/**
 * Netlify cuts a request off at 30 s (504, which iPhone Safari showed as "The
 * string did not match the expected pattern"). A cold start translating ~260
 * titles took ~38 s, so reply by this deadline with whatever is translated;
 * the rest stay Vietnamese for now and the translation keeps filling the cache
 * for the next load.
 */
const REPLY_BY_MS = 20_000;
let translating: Promise<void> | null = null;

function translateInto(todo: VnexpressListItem[]): Promise<void> {
  if (translating) return translating;
  translating = (async () => {
    try {
      const en = await translateTitles(todo.map((i) => i.titleVi));
      todo.forEach((i, k) => en[k] && titleCache.set(i.url, en[k]!));
    } catch (e) {
      // Titles stay Vietnamese if both translators fail; the list still works.
      console.warn("[vnexpress/list] translate", e instanceof Error ? e.message : e);
    } finally {
      translating = null;
    }
  })();
  return translating;
}

const readList = createListCache<VnexpressListItemEn>("list:vnexpress", 5 * 60_000, async (known) => {
  for (const i of known) if (!titleCache.has(i.url)) titleCache.set(i.url, i.titleEn);
  const started = Date.now();
  const items = (await fetchVnexpressLatest()).slice(0, LIST_SIZE);
  const todo = items.filter((i) => !titleCache.has(i.url));
  if (todo.length) {
    const wait = Math.max(0, REPLY_BY_MS - (Date.now() - started));
    await Promise.race([translateInto(todo), new Promise((r) => setTimeout(r, wait))]);
  }
  return {
    items: items.map((i) => ({ ...i, titleEn: titleCache.get(i.url) ?? i.titleVi })),
    // Only keep a fully translated list, so a refused translation is retried.
    complete: items.every((i) => titleCache.has(i.url)),
  };
});

/** GET /api/vnexpress/list — latest vnexpress.net stories with English titles. */
export async function GET() {
  try {
    const { items, complete, refreshing } = await readList();
    return NextResponse.json(
      { items, refreshing },
      // Never let the CDN keep an old list or one with untranslated titles.
      { headers: { "Cache-Control": complete ? "public, s-maxage=600, stale-while-revalidate=1200" : "no-store" } },
    );
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load VnExpress." }, { status: 502 });
  }
}
