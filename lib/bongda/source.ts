/**
 * bongda.com.vn (Vietnamese football news) for the in-app English reader:
 * the latest stories from its news sitemap (robots.txt allows it) and the
 * text of one story. Personal, signed-in reading only.
 */
import { parseHTML } from "linkedom";

const UA = "Mozilla/5.0 (compatible; KenWorkspace/1.0; private in-app article reader)";
export const BONGDA_SITEMAP_URL = "https://bongda.com.vn/news-sitemap.xml";

export interface BongdaListItem {
  url: string;
  titleVi: string;
  publishedAt: string | null;
  keywords: string[];
  image: string | null;
}

export function isAllowedBongdaUrl(u: URL): boolean {
  return u.protocol === "https:" && (u.hostname === "bongda.com.vn" || u.hostname === "www.bongda.com.vn");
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

async function get(url: string, timeoutMs = 20_000): Promise<string> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: { "User-Agent": UA, Accept: "text/html,application/xml;q=0.9,*/*;q=0.8" },
    });
    if (!res.ok) throw new Error(`bongda.com.vn HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

/** Lowercase, no Vietnamese accents ("Hà Nội" → "ha noi"). */
const plain = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Vietnamese football (national teams, V-League clubs and players): left out of the list. */
const VN_TERMS = [
  "viet nam", "vietnam", "v-league", "v.league", "vleague", "hang nhat", "cup quoc gia",
  "slna", "song lam nghe an", "thanh hoa", "ninh binh", "cong an ha noi", "cahn", "ha noi fc",
  "hoang anh gia lai", "hagl", "dong nai", "bac ninh", "ha tinh", "hong linh", "hai phong",
  "nam dinh", "binh duong", "viettel", "the cong", "quang nam", "da nang", "binh dinh",
  "tp.hcm", "tphcm", "becamex", "pvf", "quang hai", "hoang duc", "kim sang-sik",
];

export function isVietnameseFootball(item: Pick<BongdaListItem, "titleVi" | "keywords">): boolean {
  const hay = [item.titleVi, ...item.keywords].map(plain);
  return VN_TERMS.some((t) => hay.some((h) => h.includes(t)));
}

/** Latest stories, newest first. */
export async function fetchBongdaLatest(): Promise<BongdaListItem[]> {
  const xml = await get(BONGDA_SITEMAP_URL);
  const items: BongdaListItem[] = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const block = m[1]!;
    const pick = (tag: string) => {
      const r = block.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`));
      return r ? decode(r[1]!) : "";
    };
    const url = pick("loc");
    const titleVi = pick("news:title");
    if (!url || !titleVi) continue;
    items.push({
      url,
      titleVi,
      publishedAt: pick("news:publication_date") || null,
      keywords: pick("news:keywords")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
      image: pick("image:loc") || null,
    });
  }
  return items.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
}

/** One block of the story, in reading order. */
export type BongdaBlock =
  | { kind: "p" | "h"; text: string }
  | { kind: "img"; src: string; caption: string };

export interface BongdaArticle {
  url: string;
  titleVi: string;
  summaryVi: string;
  publishedAt: string | null;
  blocks: BongdaBlock[];
}

export async function fetchBongdaArticle(url: string): Promise<BongdaArticle> {
  const html = await get(url, 25_000);
  if (html.length > 3_000_000) throw new Error("Page too large to process.");
  // Parse only <head> and the story (<article class="contentEditor">): the
  // full page is ~500 KB of menus and widgets and takes ~30x longer.
  const start = html.indexOf('<article class="contentEditor"');
  const end = start >= 0 ? html.indexOf("</article>", start) : -1;
  const headEnd = html.indexOf("</head>");
  const slim =
    start >= 0 && end > start
      ? `<html>${headEnd > 0 ? html.slice(html.indexOf("<head"), headEnd + 7) : ""}<body>${html.slice(start, end + 10)}</body></html>`
      : html;
  const doc = parseHTML(slim).document as unknown as Document;
  const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

  const body = doc.querySelector("section.contentDetail");
  if (!body) throw new Error("Could not find the story text on this page.");

  const blocks: BongdaBlock[] = [];
  for (const el of Array.from(body.querySelectorAll("p, h2, h3, h4, figure, li"))) {
    // Skip ads, embeds and "read more" boxes inside the story.
    if (el.closest("[class*='ads'], [class*='relate'], [class*='box'], table, blockquote.twitter-tweet")) continue;
    const tag = el.tagName.toLowerCase();
    if (tag === "figure") {
      // Galleries (player ratings…) nest figures inside captions: take this
      // figure's own image and caption only.
      const img = el.querySelector(":scope > img, :scope > a > img, :scope > picture img");
      const src = img?.getAttribute("src") || img?.getAttribute("data-src") || "";
      const cap = el.querySelector(":scope > figcaption")?.cloneNode(true) as Element | undefined;
      cap?.querySelectorAll("figure").forEach((f) => f.remove());
      if (src) blocks.push({ kind: "img", src: new URL(src, url).toString(), caption: text(cap) });
      continue;
    }
    if (el.parentElement?.closest("figure")) continue;
    if (tag === "li" && el.querySelector("p")) continue; // the <p> inside is taken on its own
    if (tag === "p" && el.closest("li")) {
      // fine: list item paragraphs read as paragraphs
    }
    const t = text(el);
    if (t.length < 2) continue;
    blocks.push({ kind: tag.startsWith("h") ? "h" : "p", text: t });
  }
  const words = blocks.reduce((n, b) => n + (b.kind === "img" ? b.caption : b.text).length, 0);
  if (words < 120) throw new Error("The story text was empty.");

  return {
    url,
    titleVi:
      text(doc.querySelector("article.contentEditor h2")) ||
      doc.querySelector('meta[property="og:title"]')?.getAttribute("content")?.trim() ||
      "Article",
    summaryVi: text(doc.querySelector("p.article-summary"))
      .replace(/^BongDa\.com\.vn\s*/i, "")
      .trim(),
    publishedAt: doc.querySelector('meta[property="article:published_time"]')?.getAttribute("content") ?? null,
    blocks,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Reader HTML from blocks (text is escaped; nothing from the page is passed through raw). */
export function blocksToHtml(summary: string, blocks: BongdaBlock[]): string {
  const parts: string[] = [];
  if (summary) parts.push(`<p><strong>${esc(summary)}</strong></p>`);
  for (const b of blocks) {
    if (b.kind === "img") {
      parts.push(
        `<figure><img src="${esc(b.src)}" alt="${esc(b.caption)}" loading="lazy" />${
          b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ""
        }</figure>`,
      );
    } else if (b.kind === "h") parts.push(`<h2>${esc(b.text)}</h2>`);
    else parts.push(`<p>${esc(b.text)}</p>`);
  }
  return parts.join("\n");
}
