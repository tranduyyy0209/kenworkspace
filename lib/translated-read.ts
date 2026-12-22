/**
 * Shared server side of the "Vietnamese story in English" readers
 * (Football from bongda.com.vn, VnExpress from vnexpress.net).
 *
 * OpenAI writes the story in natural English once, and the result is stored
 * (public.bongda_translations, keyed by URL for every site). Without OpenAI
 * access, budget or on an error it falls back to Google's free translator,
 * and to the Vietnamese original (with a retry offer) if that refuses too.
 */
import { NextResponse } from "next/server";
import { blocksToHtml, type BongdaBlock } from "@/lib/bongda/source";
import { translateSegments } from "@/lib/bongda/translate";
import {
  aiTranslateSegments,
  BONGDA_AI_MODEL,
  estimateAiTranslateUsd,
  type AiTranslateStyle,
} from "@/lib/bongda/ai-translate";
import { getStoredTranslation, storeTranslation } from "@/lib/bongda/translation-store";
import { assertOpenAiBudget } from "@/lib/openai-usage-budget";

export type TranslateEngine = "openai" | "google" | "none";

export interface TranslatedReadPayload {
  url: string;
  title: string;
  titleVi: string;
  html: string;
  htmlVi: string;
  publishedAt: string | null;
  translated: boolean;
  engine: TranslateEngine;
}

export interface VietnameseStory {
  titleVi: string;
  summaryVi: string;
  publishedAt: string | null;
  blocks: BongdaBlock[];
}

/** Per-user answer (AI needs a signed-in user): browser cache only. */
const HEADERS = { "Cache-Control": "private, max-age=3600" };

const cache = new Map<string, TranslatedReadPayload>();
const CACHE_MAX = 300;

function remember(p: TranslatedReadPayload) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(p.url, p);
}

function applySegments(blocks: BongdaBlock[], en: string[], offset: number): BongdaBlock[] {
  return blocks.map((b, i) =>
    b.kind === "img" ? { ...b, caption: en[i + offset] || b.caption } : { ...b, text: en[i + offset] || b.text },
  );
}

export async function translatedReadResponse(
  req: Request,
  key: string,
  loadStory: (url: string) => Promise<VietnameseStory>,
  style: AiTranslateStyle,
): Promise<NextResponse> {
  const hit = cache.get(key);
  if (hit?.engine === "openai") return NextResponse.json(hit, { headers: HEADERS });

  // Stored AI translation with its Vietnamese original: no trip to the site.
  const stored = await getStoredTranslation(key);
  if (stored?.html_vi && stored.title_vi) {
    const p: TranslatedReadPayload = {
      url: key,
      title: stored.title,
      titleVi: stored.title_vi,
      html: stored.html,
      htmlVi: stored.html_vi,
      publishedAt: stored.published_at,
      translated: true,
      engine: "openai",
    };
    remember(p);
    return NextResponse.json(p, { headers: HEADERS });
  }

  let a: VietnameseStory;
  try {
    a = await loadStory(key);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not load the story.", url: key },
      { status: 422 },
    );
  }
  const htmlVi = blocksToHtml(a.summaryVi, a.blocks);
  const base = { url: key, titleVi: a.titleVi, htmlVi, publishedAt: a.publishedAt };
  const segs = [a.titleVi, a.summaryVi, ...a.blocks.map((b) => (b.kind === "img" ? b.caption : b.text))];

  // 1) OpenAI (signed-in user with access, within the daily budget).
  try {
    await assertOpenAiBudget(req, estimateAiTranslateUsd(segs));
    // Spend is recorded by the OpenAI client itself (lib/openai-client.ts).
    const ai = await aiTranslateSegments(segs, style);
    const p: TranslatedReadPayload = {
      ...base,
      title: ai.segments[0] || a.titleVi,
      html: blocksToHtml(ai.segments[1] || a.summaryVi, applySegments(a.blocks, ai.segments, 2)),
      translated: true,
      engine: "openai",
    };
    await storeTranslation(key, {
      title: p.title,
      html: p.html,
      model: BONGDA_AI_MODEL,
      title_vi: a.titleVi,
      html_vi: htmlVi,
      published_at: a.publishedAt,
    });
    remember(p);
    return NextResponse.json(p, { headers: HEADERS });
  } catch (e) {
    console.warn("[translated-read] OpenAI translation skipped:", e instanceof Error ? e.message : e);
  }

  // 2) Google's free translator.
  if (hit?.engine === "google") return NextResponse.json(hit, { headers: HEADERS });
  try {
    const en = await translateSegments(segs);
    const p: TranslatedReadPayload = {
      ...base,
      title: en[0] || a.titleVi,
      html: blocksToHtml(en[1] || a.summaryVi, applySegments(a.blocks, en, 2)),
      translated: true,
      engine: "google",
    };
    remember(p);
    return NextResponse.json(p, { headers: HEADERS });
  } catch (e) {
    console.warn("[translated-read] Google translation failed:", e instanceof Error ? e.message : e);
  }

  // 3) Vietnamese original; the reader offers a retry.
  return NextResponse.json(
    { ...base, title: a.titleVi, html: htmlVi, translated: false, engine: "none" } satisfies TranslatedReadPayload,
    { headers: { "Cache-Control": "no-store" } },
  );
}
