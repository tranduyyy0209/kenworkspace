import { plainTextForSpeech } from "@/lib/english-speech";

const audioUrlCache = new Map<string, string>();

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function clampRate(rate: number): number {
  return Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
}

function pauseAfterSentenceMs(_rate: number): number {
  return 0;
}

export async function fetchAzureTtsUrl(text: string, voice: string): Promise<string> {
  const key = `${voice}:${text}`;
  const hit = audioUrlCache.get(key);
  if (hit) return hit;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(800 * attempt);
    try {
      const res = await fetch("/api/azure-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice }),
      });
      if (!res.ok) throw new Error(`azure_tts_unavailable:${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioUrlCache.set(key, url);
      return url;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

/**
 * One sentence with the free Google voice (/api/google-tts): ~2 s per sentence,
 * used when Kokoro is not ready or not possible (phones), and when the
 * Microsoft voice fails. Never OpenAI (paid).
 */
export async function fetchGoogleSentenceTtsUrl(text: string): Promise<string> {
  const key = `google:${text}`;
  const hit = audioUrlCache.get(key);
  if (hit) return hit;
  const res = await fetch(`/api/google-tts?lang=en&text=${encodeURIComponent(text)}`);
  if (!res.ok) throw new Error(`google_tts_unavailable:${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  audioUrlCache.set(key, url);
  return url;
}

export function googleSentenceTtsCached(text: string): boolean {
  return audioUrlCache.has(`google:${text}`);
}

export type ArticleAzureSpeechHandle = {
  pause: () => void;
  resume: () => void;
  stop: () => void;
  getCurrentTime: () => number;
};

/** Article listen via Azure Neural TTS (high quality, free 500K chars/month on F0 tier). */
export function startArticleAzureSpeech(
  sentences: string[],
  opts: {
    startIndex?: number;
    rate?: number;
    voice?: string;
    /** Audio source per sentence (default: Microsoft voices via /api/azure-tts). */
    fetchUrl?: (text: string, voice: string) => Promise<string>;
    /** Sentences prepared ahead of the one playing (default 3). */
    prefetchCount?: number;
    /** True when a sentence's audio is ready (skips the buffering state). */
    isCached?: (text: string, voice: string) => boolean;
    onSentenceIndex: (index: number) => void;
    onState: (state: "playing" | "paused" | "idle" | "buffering") => void;
  },
): ArticleAzureSpeechHandle {
  const signal = { stopped: false };
  let paused = false;
  let resumeIndex = Math.max(
    0,
    Math.min(opts.startIndex ?? 0, Math.max(0, sentences.length - 1)),
  );
  const rate = clampRate(opts.rate ?? 1);
  const voice = opts.voice ?? "en-US-JennyNeural";
  const fetchUrl = opts.fetchUrl ?? fetchAzureTtsUrl;
  const prefetchCount = opts.prefetchCount ?? 3;
  const isCached = opts.isCached ?? ((text: string, v: string) => audioUrlCache.has(`${v}:${text}`));
  let currentAudio: HTMLAudioElement | null = null;
  /** Audio seconds of the current sentence's finished chunks. */
  let sentenceDone = 0;

  const stop = () => {
    signal.stopped = true;
    paused = false;
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    opts.onState("idle");
  };

  const pause = () => {
    if (signal.stopped || paused) return;
    paused = true;
    currentAudio?.pause();
    opts.onState("paused");
  };

  const resume = () => {
    if (signal.stopped || !paused) return;
    paused = false;
    opts.onState("playing");
    if (currentAudio?.paused) {
      void currentAudio.play().catch(() => {});
    }
  };

  const preloadedAudios = new Map<string, HTMLAudioElement>();

  const prefetchAhead = (fromIdx: number) => {
    for (let j = 1; j <= prefetchCount; j++) {
      const next = sentences[fromIdx + j];
      if (!next) break;
      const ns = plainTextForSpeech(next);
      if (!ns || preloadedAudios.has(ns)) continue;
      void fetchUrl(ns, voice).then(url => {
        if (signal.stopped) return;
        const audio = new Audio(url);
        audio.preload = "auto";
        audio.playbackRate = rate;
        preloadedAudios.set(ns, audio);
      }).catch(() => {});
    }
  };

  void (async () => {
    if (!sentences.length) {
      opts.onState("idle");
      return;
    }

    opts.onState("playing");

    let i = resumeIndex;
    while (i < sentences.length) {
      if (signal.stopped) break;
      while (paused && !signal.stopped) {
        await sleep(80);
      }
      if (signal.stopped) break;

      opts.onSentenceIndex(i);
      sentenceDone = 0;
      const sentence = sentences[i] ?? "";
      const spoken = plainTextForSpeech(sentence);

      // Show buffering only if audio not already preloaded
      const alreadyCached = !spoken || isCached(spoken, voice) || preloadedAudios.has(spoken);
      // Request this sentence before the prefetches, so a one-at-a-time
      // engine (Kokoro) works on it first.
      const urlPromise = spoken ? fetchUrl(spoken, voice) : null;
      urlPromise?.catch(() => {});
      // Warm cache + preload Audio element for next 3 sentences while current plays
      prefetchAhead(i);

      if (spoken && urlPromise) {
        if (!alreadyCached) opts.onState("buffering");

        try {
          const url = await urlPromise;
          if (signal.stopped) break;
          await new Promise<void>((resolve, reject) => {
            const audio = preloadedAudios.get(spoken) ?? new Audio(url);
            preloadedAudios.delete(spoken);
            currentAudio = audio;
            audio.playbackRate = rate;
            const done = () => {
              if (Number.isFinite(audio.duration)) sentenceDone += audio.duration;
              if (currentAudio === audio) currentAudio = null;
              resolve();
            };
            audio.addEventListener("ended", done, { once: true });
            audio.addEventListener(
              "error",
              () => {
                if (currentAudio === audio) currentAudio = null;
                reject(new Error("azure_tts_play"));
              },
              { once: true },
            );
            if (paused) {
              resolve();
              return;
            }
            opts.onState("playing");
            void audio.play().catch(reject);
          });
        } catch {
          // Skip failed sentence and continue rather than stopping entirely
          opts.onState("playing");
        }
      }

      if (signal.stopped) break;
      if (!paused) {
        const gap = pauseAfterSentenceMs(rate);
        if (gap > 0) await sleep(gap);
        i += 1;
        resumeIndex = i;
      }
    }

    if (!signal.stopped) {
      opts.onSentenceIndex(-1);
      opts.onState("idle");
    }
  })();

  return {
    pause,
    resume,
    stop,
    // Seconds into the current sentence, in real (wall-clock) time.
    getCurrentTime: () => (sentenceDone + (currentAudio?.currentTime ?? 0)) / rate,
  };
}

export function articleAzureSpeechSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined";
}
