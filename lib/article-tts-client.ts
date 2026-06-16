import { chunkTextForTts } from "@/lib/article-tts-text";
import { OPENAI_TTS_CACHE_VERSION } from "@/lib/openai-tts-config";
import {
  getArticleTtsIdbBlob,
  putArticleTtsIdbBlob,
} from "@/lib/article-tts-idb-cache";
import { preferredOpenAiTtsVoice } from "@/lib/tts-voice-preference";

const audioUrlCache = new Map<string, string>();

/** Max chunks synthesized ahead of playback (chunk 0 + this many). */
const ARTICLE_TTS_LOOKAHEAD = 1;

function ttsCacheKey(cacheKey: string): string {
  return `${OPENAI_TTS_CACHE_VERSION}:${cacheKey}`;
}

async function readTtsResponseBlob(res: Response): Promise<Blob> {
  const type = res.headers.get("Content-Type") ?? "";
  if (type.includes("audio/")) {
    const blob = await res.blob();
    return blob.type ? blob : new Blob([blob], { type: "audio/mpeg" });
  }
  const data = (await res.json()) as {
    audioBase64?: string;
    contentType?: string;
    error?: string;
  };
  if (data.error) throw new Error(data.error);
  if (!data.audioBase64) throw new Error("Could not synthesize article audio");
  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: data.contentType || "audio/mpeg" });
}

async function synthesizeChunk(
  text: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const voice = preferredOpenAiTtsVoice();
  const res = await fetch("/api/article-tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
    signal,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as { error?: string } | null;
    if (res.status === 504 || res.status === 502) {
      throw new Error("Article audio timed out — try Retry");
    }
    if (res.status === 429) {
      const msg = err?.error ?? "";
      if (/insufficient_quota|daily_budget_exceeded/i.test(msg)) {
        throw new Error(msg);
      }
      throw new Error("Article audio rate limited — wait a moment and Retry");
    }
    throw new Error(err?.error ?? "Could not synthesize article audio");
  }
  return readTtsResponseBlob(res);
}

async function synthesizeChunkWithRetry(
  text: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const maxAttempts = 3;
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    try {
      return await synthesizeChunk(text, signal);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";
      const isInsufficientQuota = /insufficient_quota|daily_budget_exceeded/i.test(msg);
      if (isInsufficientQuota) {
        openAiTtsAvailableCache = false;
        throw err;
      }

      const isRateLimit = /rate limit|429/i.test(msg);
      const delay = isRateLimit ? 2500 * (attempt + 1) : 700 * (attempt + 1);
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}

export type ArticleTtsProgress = {
  current: number;
  total: number;
};

export type ArticleTtsStream = {
  totalChunks: number;
  /** Full merged audio when every chunk is ready (null until then). */
  getCachedFullUrl: () => string | null;
  waitForChunk: (index: number) => Promise<Blob>;
  abort: () => void;
};

/**
 * On-demand TTS — synthesize each chunk only when waitForChunk() is called.
 * Playback prefetches a couple of chunks ahead instead of loading the whole article.
 */
export function startArticleTtsStream(
  cacheKey: string,
  speechText: string,
  onProgress?: (p: ArticleTtsProgress) => void,
): ArticleTtsStream {
  const fullKey = ttsCacheKey(`${preferredOpenAiTtsVoice()}:${cacheKey}`);
  const cachedFull = audioUrlCache.get(fullKey);

  const chunks = chunkTextForTts(speechText);
  let totalChunks = chunks.length;
  let fullMergedMode = false;

  if (!totalChunks) {
    return {
      totalChunks: 0,
      getCachedFullUrl: () => cachedFull ?? null,
      waitForChunk: async () => {
        throw new Error("No text to synthesize");
      },
      abort: () => {},
    };
  }

  if (cachedFull) {
    return {
      totalChunks: 1,
      getCachedFullUrl: () => cachedFull,
      waitForChunk: async (index) => {
        if (index !== 0) throw new Error("Chunk out of range");
        const res = await fetch(cachedFull);
        return res.blob();
      },
      abort: () => {},
    };
  }

  const ac = new AbortController();
  const blobs: Array<Blob | undefined> = new Array(totalChunks);
  const inFlight = new Map<number, Promise<Blob>>();
  let mergedUrl: string | null = null;

  const notifyProgress = () => {
    onProgress?.({
      current: blobs.filter(Boolean).length,
      total: fullMergedMode ? 1 : totalChunks,
    });
  };

  const maybeMergeAndCache = () => {
    if (ac.signal.aborted || !blobs.every(Boolean)) return;
    const merged = new Blob(blobs as Blob[], { type: "audio/mpeg" });
    mergedUrl = URL.createObjectURL(merged);
    audioUrlCache.set(fullKey, mergedUrl);
    void putArticleTtsIdbBlob(fullKey, merged);
  };

  const prefetchLookahead = (fromIndex: number) => {
    if (fullMergedMode) return;
    for (let i = 1; i <= ARTICLE_TTS_LOOKAHEAD; i += 1) {
      const idx = fromIndex + i;
      if (idx >= totalChunks || blobs[idx] || inFlight.has(idx)) continue;
      void synthesizeOne(idx).catch(() => {});
    }
  };

  const synthesizeOne = (index: number): Promise<Blob> => {
    if (fullMergedMode) {
      return index === 0 && blobs[0]
        ? Promise.resolve(blobs[0]!)
        : Promise.reject(new Error("Chunk out of range"));
    }
    if (blobs[index]) return Promise.resolve(blobs[index]!);
    if (index < 0 || index >= totalChunks) {
      return Promise.reject(new Error("Chunk out of range"));
    }

    const existing = inFlight.get(index);
    if (existing) return existing;

    const task = synthesizeChunkWithRetry(chunks[index]!, ac.signal)
      .then((blob) => {
        if (ac.signal.aborted) {
          throw new DOMException("Aborted", "AbortError");
        }
        blobs[index] = blob;
        notifyProgress();
        maybeMergeAndCache();
        prefetchLookahead(index);
        return blob;
      })
      .finally(() => {
        inFlight.delete(index);
      });

    inFlight.set(index, task);
    return task;
  };

  const waitForChunk = (index: number): Promise<Blob> =>
    synthesizeOne(index);

  void (async () => {
    const idbBlob = await getArticleTtsIdbBlob(fullKey);
    if (idbBlob && !ac.signal.aborted) {
      fullMergedMode = true;
      totalChunks = 1;
      mergedUrl = URL.createObjectURL(idbBlob);
      audioUrlCache.set(fullKey, mergedUrl);
      blobs[0] = idbBlob;
      notifyProgress();
      return;
    }
    notifyProgress();
  })();

  return {
    get totalChunks() {
      return fullMergedMode ? 1 : chunks.length;
    },
    getCachedFullUrl: () => mergedUrl ?? cachedFull ?? null,
    waitForChunk,
    abort: () => ac.abort(),
  };
}

export async function fetchArticleTtsAudioUrl(
  cacheKey: string,
  speechText: string,
  onProgress?: (p: ArticleTtsProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const cached = audioUrlCache.get(ttsCacheKey(cacheKey));
  if (cached) return cached;

  const stream = startArticleTtsStream(cacheKey, speechText, onProgress);
  const abort = () => stream.abort();
  signal?.addEventListener("abort", abort, { once: true });

  try {
    for (let i = 0; i < stream.totalChunks; i++) {
      await stream.waitForChunk(i);
    }
    const url = stream.getCachedFullUrl();
    if (!url) throw new Error("Could not synthesize article audio");
    return url;
  } finally {
    signal?.removeEventListener("abort", abort);
  }
}

let openAiTtsAvailableCache: boolean | null = null;
let openAiTtsAvailableInflight: Promise<boolean> | null = null;

export function articleTtsAvailable(): Promise<boolean> {
  if (openAiTtsAvailableCache != null) {
    return Promise.resolve(openAiTtsAvailableCache);
  }
  if (openAiTtsAvailableInflight) {
    return openAiTtsAvailableInflight;
  }
  openAiTtsAvailableInflight = fetch("/api/article-tts")
    .then((r) => r.json())
    .then((d: { available?: boolean }) => {
      openAiTtsAvailableCache = Boolean(d.available);
      return openAiTtsAvailableCache;
    })
    .catch(() => {
      openAiTtsAvailableCache = false;
      return false;
    })
    .finally(() => {
      openAiTtsAvailableInflight = null;
    });
  return openAiTtsAvailableInflight;
}

export async function playOpenAiSpeech(
  text: string,
  signal?: AbortSignal,
): Promise<boolean> {
  const spoken = text.trim();
  if (!spoken) return false;
  try {
    const url = await fetchArticleTtsAudioUrl(`speak:${spoken}`, spoken, undefined, signal);
    const audio = new Audio(url);
    await audio.play();
    return true;
  } catch {
    return false;
  }
}
