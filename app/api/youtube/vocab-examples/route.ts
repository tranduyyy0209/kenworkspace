import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/get-auth-user";
import { resolveVocabYoutubeExamples } from "@/lib/youtube-vocab-examples";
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

function cacheSet(normalizedWord: string, body: unknown) {
  if (vocabExamplesCache.size >= VOCAB_EXAMPLES_CACHE_MAX) {
    const oldest = vocabExamplesCache.keys().next().value;
    if (oldest !== undefined) vocabExamplesCache.delete(oldest);
  }
  vocabExamplesCache.set(normalizedWord, {
    exp: Date.now() + VOCAB_EXAMPLES_CACHE_TTL_MS,
    body,
  });
}

export async function GET(req: Request) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const word = new URL(req.url).searchParams.get("word")?.trim();
  if (!word || word.length < 2) {
    return NextResponse.json({ error: "word required (min 2 chars)" }, { status: 400 });
  }

  if (!getYoutubeApiKey()) {
    return NextResponse.json({ error: YOUTUBE_KEY_MISSING_MESSAGE }, { status: 503 });
  }

  const cacheKey = `${word.toLowerCase()}:v10`;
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
