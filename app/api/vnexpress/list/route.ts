import { NextResponse } from "next/server";
import { fetchVnexpressLatest, type VnexpressListItem } from "@/lib/vnexpress/source";
import { translateTitles } from "@/lib/bongda/translate";

export const runtime = "nodejs";
export const maxDuration = 45;

export interface VnexpressListItemEn extends VnexpressListItem {
  titleEn: string;
}

/** Up to 20 per feed (13 feeds); titles translate in a few requests. */
const LIST_SIZE = 260;

/** Titles already translated, so a refresh only translates new stories. */
const titleCache = new Map<string, string>();

let last: { at: number; items: VnexpressListItemEn[] } | null = null;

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
const TTL_MS = 5 * 60_000;
const HEADERS = { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" };

/** GET /api/vnexpress/list — latest vnexpress.net stories with English titles. */
export async function GET() {
  if (last && Date.now() - last.at < TTL_MS) return NextResponse.json({ items: last.items }, { headers: HEADERS });
  const started = Date.now();
  try {
    const items = (await fetchVnexpressLatest()).slice(0, LIST_SIZE);
    const todo = items.filter((i) => !titleCache.has(i.url));
    if (todo.length) {
      const wait = Math.max(0, REPLY_BY_MS - (Date.now() - started));
      await Promise.race([translateInto(todo), new Promise((r) => setTimeout(r, wait))]);
    }
    const out: VnexpressListItemEn[] = items.map((i) => ({ ...i, titleEn: titleCache.get(i.url) ?? i.titleVi }));
    // Only keep a fully translated list, so a refused translation is retried.
    const complete = out.every((i) => titleCache.has(i.url));
    if (complete) last = { at: Date.now(), items: out };
    // Never let the CDN keep a list with untranslated titles.
    return NextResponse.json({ items: out }, { headers: complete ? HEADERS : { "Cache-Control": "no-store" } });
  } catch (e) {
    if (last) return NextResponse.json({ items: last.items }, { headers: HEADERS });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load VnExpress." }, { status: 502 });
  }
}
