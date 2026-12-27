import { NextResponse } from "next/server";
import { fetchBongdaLatest, isVietnameseFootball, type BongdaListItem } from "@/lib/bongda/source";
import { translateTitles } from "@/lib/bongda/translate";
import { createListCache } from "@/lib/list-cache.server";

export const runtime = "nodejs";
export const maxDuration = 45;

export interface BongdaListItemEn extends BongdaListItem {
  titleEn: string;
}

/** Newest stories listed (about half a day); keeps title translation to 1–2 requests. */
const LIST_SIZE = 60;

/** Titles already translated, so a refresh only translates new stories. */
const titleCache = new Map<string, string>();

const readList = createListCache<BongdaListItemEn>("list:bongda", 5 * 60_000, async (known) => {
  for (const i of known) if (!titleCache.has(i.url)) titleCache.set(i.url, i.titleEn);
  const items = (await fetchBongdaLatest()).filter((i) => !isVietnameseFootball(i)).slice(0, LIST_SIZE);
  const todo = items.filter((i) => !titleCache.has(i.url));
  if (todo.length) {
    try {
      const en = await translateTitles(todo.map((i) => i.titleVi));
      todo.forEach((i, k) => en[k] && titleCache.set(i.url, en[k]!));
    } catch (e) {
      // Titles stay Vietnamese if both translators fail; the list still works.
      console.warn("[bongda/list] translate", e instanceof Error ? e.message : e);
    }
  }
  return {
    items: items.map((i) => ({ ...i, titleEn: titleCache.get(i.url) ?? i.titleVi })),
    // Only keep a fully translated list, so a refused translation is retried.
    complete: items.every((i) => titleCache.has(i.url)),
  };
});

/** GET /api/bongda/list — latest bongda.com.vn stories with English titles. */
export async function GET() {
  try {
    const { items, complete, refreshing } = await readList();
    return NextResponse.json(
      { items, refreshing },
      // Never let the CDN keep an old list or one with untranslated titles.
      { headers: { "Cache-Control": complete ? "public, s-maxage=600, stale-while-revalidate=1200" : "no-store" } },
    );
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load bongda.com.vn" }, { status: 502 });
  }
}
