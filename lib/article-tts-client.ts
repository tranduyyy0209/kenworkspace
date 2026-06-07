import { chunkTextForTts } from "@/lib/article-tts-text";
import { OPENAI_TTS_CACHE_VERSION } from "@/lib/openai-tts-config";

const audioUrlCache = new Map<string, string>();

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

export type ArticleTtsProgress = {
  current: number;
  total: number;
};

export async function fetchArticleTtsAudioUrl(
  cacheKey: string,
  speechText: string,
  onProgress?: (p: ArticleTtsProgress) => void,
  signal?: AbortSignal,
): Promise<string> {
  const cached = audioUrlCache.get(ttsCacheKey(cacheKey));
  if (cached) return cached;

  const chunks = chunkTextForTts(speechText);
  if (!chunks.length) {
    throw new Error("No text to synthesize");
  }

  const blobs: Blob[] = [];
  for (let i = 0; i < chunks.length; i++) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onProgress?.({ current: i + 1, total: chunks.length });

    const res = await fetch("/api/article-tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: chunks[i] }),
      signal,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.status === 504 || res.status === 502) {
        throw new Error("Article audio timed out — try Retry");
      }
      throw new Error(err?.error ?? "Could not synthesize article audio");
    }
    blobs.push(await readTtsResponseBlob(res));
  }

  const url = URL.createObjectURL(new Blob(blobs, { type: "audio/mpeg" }));
  audioUrlCache.set(ttsCacheKey(cacheKey), url);
  return url;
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
