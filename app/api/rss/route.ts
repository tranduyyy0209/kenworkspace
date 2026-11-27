import { NextRequest, NextResponse } from "next/server";
import Parser from "rss-parser";
import { listRssSources, resolveRssSource } from "@/lib/rss-sources";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * Prevent every CDN layer from caching this endpoint. Netlify was collapsing
 * responses across `?source=...` combos, causing all tabs to show the same feed
 * on deploy. Each request must reach the Lambda so the in-memory `feedCache`
 * — keyed by source — can do the right thing.
 */
const NO_CACHE_HEADERS = {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    "CDN-Cache-Control": "no-store",
    "Netlify-CDN-Cache-Control": "no-store",
    Vary: "*",
};

export type RssItem = {
    id: string;
    title: string;
    url: string;
    summary: string | null;
    author: string | null;
    publishedAt: string | null;
    source: string;
    thumbnail: string | null;
    category: string | null;
    readingTime: number;
};

type ParserExtras = {
    "media:content"?: { $?: { url?: string } };
    "media:thumbnail"?: { $?: { url?: string } };
    enclosure?: { url?: string; type?: string };
    "content:encoded"?: string;
    categories?: string[];
    creator?: string;
    author?: string;
};

const parser: Parser<Record<string, never>, ParserExtras> = new Parser({
    timeout: 15_000,
    customFields: {
        item: [
            ["media:content", "media:content"],
            ["media:thumbnail", "media:thumbnail"],
            ["content:encoded", "content:encoded"],
        ],
    },
});

const CACHE_TTL_MS = 30 * 60 * 1000;
type CacheEntry = { items: RssItem[]; expiresAt: number };
const feedCache = new Map<string, CacheEntry>();

function stripHtml(s: string): string {
    return s
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<script[\s\S]*?<\/script>/gi, "")
        .replace(/<[^>]+>/g, "")
        .replace(/\s+/g, " ")
        .trim();
}

function firstImgFromHtml(html: string | undefined | null): string | null {
    if (!html) return null;
    const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
    return m ? m[1] : null;
}

function computeReadingTime(text: string): number {
    const words = text.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
}

function normalizeItem(
    raw: Parser.Item & ParserExtras,
    sourceName: string,
): RssItem | null {
    const title = raw.title?.trim();
    const url = raw.link?.trim();
    if (!title || !url) return null;

    const htmlBody =
        raw["content:encoded"] ?? raw.content ?? raw.contentSnippet ?? raw.summary ?? "";
    const summary = htmlBody ? stripHtml(htmlBody).slice(0, 400) : null;

    const thumbnail =
        raw["media:content"]?.$?.url ??
        raw["media:thumbnail"]?.$?.url ??
        (raw.enclosure?.type?.startsWith("image/") ? raw.enclosure.url ?? null : null) ??
        firstImgFromHtml(raw["content:encoded"] ?? raw.content ?? null);

    const author = raw.creator ?? raw.author ?? null;
    const category = Array.isArray(raw.categories) ? raw.categories[0] ?? null : null;

    return {
        id: raw.guid ?? url,
        title,
        url,
        summary,
        author,
        publishedAt: raw.isoDate ?? raw.pubDate ?? null,
        source: sourceName,
        thumbnail: thumbnail ?? null,
        category,
        readingTime: computeReadingTime(summary ?? title),
    };
}

async function fetchFeed(source: { name: string; url: string }): Promise<RssItem[]> {
    const cached = feedCache.get(source.name);
    if (cached && Date.now() < cached.expiresAt) return cached.items;

    const feed = await parser.parseURL(source.url);
    const items = (feed.items ?? [])
        .map((it) => normalizeItem(it, source.name))
        .filter((v): v is RssItem => v !== null);

    feedCache.set(source.name, { items, expiresAt: Date.now() + CACHE_TTL_MS });
    return items;
}

export async function GET(req: NextRequest) {
    const sourceParam = req.nextUrl.searchParams.get("source")?.trim() ?? "";

    if (!sourceParam) {
        const sources = await listRssSources();
        return NextResponse.json({ sources }, { headers: NO_CACHE_HEADERS });
    }

    const source = await resolveRssSource(sourceParam);
    if (!source) {
        return NextResponse.json(
            { error: `Unknown RSS source: ${sourceParam}` },
            { status: 404, headers: NO_CACHE_HEADERS },
        );
    }

    try {
        const items = await fetchFeed(source);
        return NextResponse.json(
            { source: source.name, label: source.label, items },
            { headers: NO_CACHE_HEADERS },
        );
    } catch (e) {
        return NextResponse.json(
            {
                error: e instanceof Error ? e.message : "Failed to fetch feed",
            },
            { status: 502, headers: NO_CACHE_HEADERS },
        );
    }
}
