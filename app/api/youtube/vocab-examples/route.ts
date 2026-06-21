import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import {
  resolveVocabYoutubeCaptions,
  resolveVocabYoutubeExamples,
  resolveVocabYoutubePreview,
} from "@/lib/youtube-vocab-examples";
import {
  getYoutubeApiKey,
  YOUTUBE_KEY_MISSING_MESSAGE,
} from "@/lib/youtube-api-key";

/** Cache identical word lookups — search + transcript fetches are expensive. */
const VOCAB_EXAMPLES_CACHE_TTL_MS = 30 * 60 * 1000;
const VOCAB_EXAMPLES_CACHE_MAX = 80;

type CachedPayload = { exp: number; body: unknown };
const vocabExamplesCache = new Map<string, CachedPayload>();

export const dynamic = "force-dynamic";

function cacheSet(key: string, body: unknown) {
  if (vocabExamplesCache.size >= VOCAB_EXAMPLES_CACHE_MAX) {
    const oldest = vocabExamplesCache.keys().next().value;
    if (oldest !== undefined) vocabExamplesCache.delete(oldest);
  }
  vocabExamplesCache.set(key, {
    exp: Date.now() + VOCAB_EXAMPLES_CACHE_TTL_MS,
    body,
  });
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const word = url.searchParams.get("word")?.trim();
  if (!word || word.length < 2) {
    return NextResponse.json({ error: "word required (min 2 chars)" }, { status: 400 });
  }

  if (!getYoutubeApiKey()) {
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });
  }

  const phase = url.searchParams.get("phase") ?? "full";
  const normalized = word.toLowerCase();

  if (phase === "preview") {
    const cacheKey = `${normalized}:v11:preview`;
    const cached = vocabExamplesCache.get(cacheKey);
    if (cached && cached.exp > Date.now()) {
      return NextResponse.json(cached.body);
    }
    try {
      const result = await resolveVocabYoutubePreview(word);
      cacheSet(cacheKey, result);
      return NextResponse.json(result);
    } catch (e) {
      console.error("[youtube/vocab-examples preview]", e);
      return NextResponse.json(
        { error: "Failed to load video examples." },
        { status: 502 },
      );
    }
  }

  if (phase === "captions") {
    const videoId = url.searchParams.get("videoId")?.trim();
    if (!videoId) {
      return NextResponse.json({ error: "videoId required" }, { status: 400 });
    }
    const cacheKey = `${normalized}:v11:cap:${videoId}`;
    const cached = vocabExamplesCache.get(cacheKey);
    if (cached && cached.exp > Date.now()) {
      return NextResponse.json(cached.body);
    }
    try {
      const result = await resolveVocabYoutubeCaptions(word, videoId, {
        title: url.searchParams.get("title")?.trim() ?? "",
        channelTitle: url.searchParams.get("channelTitle")?.trim() ?? "",
        thumbnail: url.searchParams.get("thumbnail")?.trim() ?? "",
      });
      cacheSet(cacheKey, result);
      return NextResponse.json(result);
    } catch (e) {
      console.error("[youtube/vocab-examples captions]", e);
      return NextResponse.json({ patch: null });
    }
  }

  const cacheKey = `${normalized}:v11:full`;
  const cached = vocabExamplesCache.get(cacheKey);
  if (cached && cached.exp > Date.now()) {
    return NextResponse.json(cached.body);
  }

  try {
    const result = await resolveVocabYoutubeExamples(word);
    cacheSet(cacheKey, result);
    return NextResponse.json(result);
  } catch (e) {
    console.error("[youtube/vocab-examples]", e);
    return NextResponse.json(
      { error: "Failed to load video examples." },
      { status: 502 },
    );
  }
}
