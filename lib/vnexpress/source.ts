/**
 * VnExpress (vnexpress.net, Vietnamese) for the in-app English reader:
 * Vietnam news from its public RSS feeds (robots.txt allows everything) and
 * the text of one story. Titles are translated with Google's free endpoint;
 * the story itself goes through lib/translated-read.
 */
import { parseHTML } from "linkedom";
import type { BongdaBlock } from "@/lib/bongda/source";
import type { VietnameseStory } from "@/lib/translated-read";

const UA = "Mozilla/5.0 (compatible; KenWorkspace/1.0; private in-app article reader)";

/** Feeds read (sport is left to the Football page). */
export const VNEXPRESS_SECTIONS = [
  "thoi-su",
  "kinh-doanh",
  "khoa-hoc-cong-nghe",
  "bat-dong-san",
  "oto-xe-may",
  "phap-luat",
  "doi-song",
  "suc-khoe",
  "giao-duc",
  "du-lich",
  "giai-tri",
  "goc-nhin",
  "the-gioi",
] as const;
export type VnexpressSection = (typeof VNEXPRESS_SECTIONS)[number];

export interface VnexpressListItem {
  url: string;
  titleVi: string;
  image: string | null;
  publishedAt: string | null;
  section: VnexpressSection;
  /** Story is about Hanoi (title or standfirst names it). */
  hanoi: boolean;
}

export function isAllowedVnexpressUrl(u: URL): boolean {
  return u.protocol === "https:" && u.hostname === "vnexpress.net";
}

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .trim();

/** Lowercase, no Vietnamese accents ("Hà Nội" → "ha noi"). */
const plain = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

async function get(url: string, timeoutMs = 20_000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
    });
    if (!res.ok) throw new Error(`vnexpress.net HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

const HANOI = /\bha noi\b/;

async function fetchSection(section: VnexpressSection): Promise<VnexpressListItem[]> {
  const xml = await get(`https://vnexpress.net/rss/${section}.rss`);
  const out: VnexpressListItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1]!;
    const pick = (tag: string) => {
      const r = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return r ? decode(r[1]!) : "";
    };
    const url = pick("link");
    const titleVi = pick("title");
    // Text stories only (video, podcast and photo pages live elsewhere or have no text).
    if (!url || !titleVi || !/^https:\/\/vnexpress\.net\/[^/]+-\d+\.html$/.test(url)) continue;
    const desc = pick("description");
    const img = desc.match(/<img[^>]+src="([^"]+)"/)?.[1] ?? null;
    const summary = desc.replace(/<[^>]+>/g, " ");
    const pub = pick("pubDate");
    const at = pub ? new Date(pub) : null;
    out.push({
      url,
      titleVi,
      image: img ? decode(img) : null,
      publishedAt: at && !Number.isNaN(at.getTime()) ? at.toISOString() : null,
      section,
      // Title names Hanoi, or the standfirst does in a news / life story
      // (health stories often just quote "a hospital in Hanoi").
      hanoi:
        HANOI.test(plain(titleVi)) ||
        ((section === "thoi-su" || section === "phap-luat" || section === "doi-song") && HANOI.test(plain(summary))),
    });
  }
  return out;
}

/**
 * Latest stories, newest first, at most `perSection` from each feed so a busy
 * feed (health posts dozens a day) does not crowd out the news.
 */
export async function fetchVnexpressLatest(perSection = 20): Promise<VnexpressListItem[]> {
  const lists = await Promise.allSettled(VNEXPRESS_SECTIONS.map(fetchSection));
  const ok = lists.flatMap((r) =>
    r.status === "fulfilled"
      ? [...r.value].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "")).slice(0, perSection)
      : [],
  );
  if (ok.length === 0) {
    const err = lists.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw err?.reason instanceof Error ? err.reason : new Error("Could not load VnExpress.");
  }
  const seen = new Map<string, VnexpressListItem>();
  for (const i of ok) if (!seen.has(i.url)) seen.set(i.url, i);
  return [...seen.values()].sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
}

export async function fetchVnexpressArticle(url: string): Promise<VietnameseStory> {
  const html = await get(url, 25_000);
  if (html.length > 3_000_000) throw new Error("Page too large to process.");
  // Parse only the story (<article class="fck_detail">): the page is mostly menus.
  const start = html.indexOf('<article class="fck_detail');
  const end = start >= 0 ? html.indexOf("</article>", start) : -1;
  const headEnd = html.indexOf("</head>");
  const head = headEnd > 0 ? html.slice(html.indexOf("<head"), headEnd + 7) : "";
  // The headline and standfirst sit just before the story on most pages.
  const topStart = html.lastIndexOf('<h1 class="title-detail', start >= 0 ? start : html.length);
  const top = topStart >= 0 && start > topStart ? html.slice(topStart, start) : "";
  const slim =
    start >= 0 && end > start ? `<html>${head}<body>${top}${html.slice(start, end + 10)}</body></html>` : html;
  const doc = parseHTML(slim).document as unknown as Document;
  const text = (el: Element | null | undefined) =>
    (el?.textContent ?? "").replace(/ /g, " ").replace(/\s+/g, " ").trim();

  const body = doc.querySelector("article.fck_detail");
  if (!body) throw new Error("Could not find the story text on this page.");

  const blocks: BongdaBlock[] = [];
  for (const el of Array.from(body.querySelectorAll("p.Normal, h2, h3, figure"))) {
    const tag = el.tagName.toLowerCase();
    if (tag === "figure") {
      // A video's poster frame is not a photo: leave it out.
      if (el.querySelector(".box_embed_video_parent, .box_embed_video, video, img.thumb-above-video")) continue;
      const img = el.querySelector("img");
      const src =
        img?.getAttribute("data-src") ||
        (img?.getAttribute("src")?.startsWith("data:") ? "" : img?.getAttribute("src")) ||
        "";
      const caption = text(el.querySelector("figcaption"));
      if (src) blocks.push({ kind: "img", src: new URL(src, url).toString(), caption });
      continue;
    }
    if (el.closest("figure, table, .box_embed_video, .box-tinlienquanv2")) continue;
    // The byline is the last right-aligned paragraph.
    if ((el.getAttribute("style") ?? "").includes("text-align:right")) continue;
    const t = text(el);
    if (t.length < 2) continue;
    blocks.push({ kind: tag === "p" ? "p" : "h", text: t });
  }
  const chars = blocks.reduce((n, b) => n + (b.kind === "img" ? 0 : b.text.length), 0);
  if (chars < 200) throw new Error("This story has no text to read (photo or video story).");

  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content")?.trim() || null;
  return {
    titleVi: text(doc.querySelector("h1.title-detail")) || meta('meta[property="og:title"]') || "Article",
    summaryVi: text(doc.querySelector("p.description")).replace(/^[A-ZĐ][^-–]{1,30}\s[-–]\s/, ""),
    publishedAt: meta('meta[itemprop="datePublished"]') ?? meta('meta[name="pubdate"]'),
    blocks,
  };
}
