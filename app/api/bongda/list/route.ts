import { NextResponse } from "next/server";
import { fetchBongdaLatest, isVietnameseFootball, type BongdaListItem } from "@/lib/bongda/source";
import { translateSegments } from "@/lib/bongda/translate";

export const runtime = "nodejs";
export const maxDuration = 45;

export interface BongdaListItemEn extends BongdaListItem {
  titleEn: string;
}

/** Newest stories listed (about half a day); keeps title translation to 1–2 requests. */
const LIST_SIZE = 60;

/** Titles already translated, so a refresh only translates new stories. */
const titleCache = new Map<string, string>();

/** Whole response kept for a few minutes: the sitemap alone takes ~1 s to fetch. */
let lastList: { at: number; items: BongdaListItemEn[] } | null = null;
const LIST_TTL_MS = 5 * 60_000;

/** GET /api/bongda/list — latest bongda.com.vn stories with English titles. */
export async function GET() {
  if (lastList && Date.now() - lastList.at < LIST_TTL_MS) {
    return NextResponse.json(
      { items: lastList.items },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" } },
    );
  }
  try {
    const items = (await fetchBongdaLatest()).filter((i) => !isVietnameseFootball(i)).slice(0, LIST_SIZE);
    const todo = items.filter((i) => !titleCache.has(i.url));
    if (todo.length) {
      try {
        const en = await translateSegments(todo.map((i) => i.titleVi));
        todo.forEach((i, k) => en[k] && titleCache.set(i.url, en[k]!));
      } catch (e) {
        // Titles stay Vietnamese if the free translator refuses; the list still works.
        console.warn("[bongda/list] translate", e instanceof Error ? e.message : e);
      }
    }
    const out: BongdaListItemEn[] = items.map((i) => ({ ...i, titleEn: titleCache.get(i.url) ?? i.titleVi }));
    // Only keep a fully translated list, so a refused translation is retried.
    if (out.every((i) => titleCache.has(i.url))) lastList = { at: Date.now(), items: out };
    return NextResponse.json(
      { items: out },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" } },
    );
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not load bongda.com.vn" }, { status: 502 });
  }
}
