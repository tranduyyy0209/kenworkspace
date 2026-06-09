import { chunkTextForTts } from "@/lib/article-tts-text";
import { OPENAI_TTS_CACHE_VERSION } from "@/lib/openai-tts-config";
import {
  getArticleTtsIdbBlob,
  putArticleTtsIdbBlob,
} from "@/lib/article-tts-idb-cache";
import { preferredOpenAiTtsVoice } from "@/lib/tts-voice-preference";

const audioUrlCache = new Map<string, string>();

/** Parallel OpenAI TTS calls per article (order preserved when merging). */
const ARTICLE_TTS_PARALLEL = 8;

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
    throw new Error(err?.error ?? "Could not synthesize article audio");
  }
  return readTtsResponseBlob(res);
}

export type ArticleTtsProgress = {
  current: number;
  total: number;
};

async function synthesizeChunksParallel(
  chunks: string[],
  startIndex: number,
  blobs: Blob[],
  onChunk?: (index: number, blob: Blob) => void,
  onProgress?: (p: ArticleTtsProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  let nextIdx = 0;
  let done = 0;
  const total = blobs.length;

  const worker = async () => {
    while (true) {
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      const offset = nextIdx;
      nextIdx += 1;
      if (offset >= chunks.length) return;

      const index = startIndex + offset;
      const blob = await synthesizeChunk(chunks[offset]!, signal);
      blobs[index] = blob;
      onChunk?.(index, blob);
      done += 1;
      onProgress?.({
        current: blobs.filter((b) => b != null).length,
        total,
      });
    }
  };

  const workerCount = Math.min(ARTICLE_TTS_PARALLEL, chunks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
}

export type ArticleTtsStream = {
  totalChunks: number;
  /** Full merged audio when every chunk is ready (null until then). */
  getCachedFullUrl: () => string | null;
  waitForChunk: (index: number) => Promise<Blob>;
  abort: () => void;
};

/**
 * Progressive TTS — chunk 0 is synthesized first, then the rest in parallel.
 * Callers can play chunk 0 while later chunks are still loading.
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
  const blobs: Blob[] = new Array(totalChunks);
  const waiters = new Map<number, Array<(blob: Blob) => void>>();
  const waitersReject = new Map<number, Array<(err: unknown) => void>>();
  let failed: unknown = null;

  const resolveChunk = (index: number, blob: Blob) => {
    blobs[index] = blob;
    onProgress?.({
      current: blobs.filter((b) => b != null).length,
      total: totalChunks,
    });
    for (const fn of waiters.get(index) ?? []) fn(blob);
    waiters.delete(index);
    waitersReject.delete(index);
  };

  const rejectAll = (err: unknown) => {
    failed = err;
    for (const fns of waitersReject.values()) {
      for (const fn of fns) fn(err);
    }
    waiters.clear();
    waitersReject.clear();
  };

  const waitForChunk = (index: number): Promise<Blob> => {
    if (failed) return Promise.reject(failed);
    if (blobs[index]) return Promise.resolve(blobs[index]!);
    if (index < 0 || index >= totalChunks) {
      return Promise.reject(new Error("Chunk out of range"));
    }
    return new Promise((resolve, reject) => {
      waiters.set(index, [...(waiters.get(index) ?? []), resolve]);
      waitersReject.set(index, [...(waitersReject.get(index) ?? []), reject]);
    });
  };

  let mergedUrl: string | null = null;

  void (async () => {
    try {
      const idbBlob = await getArticleTtsIdbBlob(fullKey);
      if (idbBlob && !ac.signal.aborted) {
        fullMergedMode = true;
        totalChunks = 1;
        mergedUrl = URL.createObjectURL(idbBlob);
        audioUrlCache.set(fullKey, mergedUrl);
        resolveChunk(0, idbBlob);
        onProgress?.({ current: 1, total: 1 });
        return;
      }

      onProgress?.({ current: 0, total: totalChunks });
      resolveChunk(0, await synthesizeChunk(chunks[0]!, ac.signal));

      if (totalChunks > 1) {
        await synthesizeChunksParallel(
          chunks.slice(1),
          1,
          blobs,
          resolveChunk,
          onProgress,
          ac.signal,
        );
      }

      if (!ac.signal.aborted && blobs.every(Boolean)) {
        const merged = new Blob(blobs as Blob[], { type: "audio/mpeg" });
        mergedUrl = URL.createObjectURL(merged);
        audioUrlCache.set(fullKey, mergedUrl);
        void putArticleTtsIdbBlob(fullKey, merged);
      }
    } catch (err) {
      if (!ac.signal.aborted) rejectAll(err);
    }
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

export function articleTtsAvailable(): Promise<boolean> {
  if (openAiTtsAvailableCache != null) {
    return Promise.resolve(openAiTtsAvailableCache);
  }
  return fetch("/api/article-tts")
    .then((r) => r.json())
    .then((d: { available?: boolean }) => {
      openAiTtsAvailableCache = Boolean(d.available);
      return openAiTtsAvailableCache;
    })
    .catch(() => {
      openAiTtsAvailableCache = false;
      return false;
    });
}
