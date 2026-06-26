import { plainTextForSpeech } from "@/lib/english-speech";
import { googleTtsChunkText } from "@/lib/google-tts-chunk";

const audioUrlCache = new Map<string, string>();

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function clampRate(rate: number): number {
  return Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
}

function pauseAfterSentenceMs(rate: number): number {
  return Math.round(40 / Math.sqrt(clampRate(rate)));
}

async function fetchGoogleTtsUrl(text: string, lang: string): Promise<string> {
  const key = `${lang}:${text}`;
  const hit = audioUrlCache.get(key);
  if (hit) return hit;

  const res = await fetch(
    `/api/google-tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text)}`,
  );
  if (!res.ok) {
    throw new Error("google_tts_unavailable");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  audioUrlCache.set(key, url);
  return url;
}

export type ArticleGoogleSpeechHandle = {
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

/** Article listen via Google Translate TTS (free, same family as translate.google.com). */
export function startArticleGoogleSpeech(
  sentences: string[],
  opts: {
    startIndex?: number;
    rate?: number;
    lang?: string;
    onSentenceIndex: (index: number) => void;
    onState: (state: "playing" | "paused" | "idle") => void;
  },
): ArticleGoogleSpeechHandle {
  const signal = { stopped: false };
  let paused = false;
  let resumeIndex = Math.max(
    0,
    Math.min(opts.startIndex ?? 0, Math.max(0, sentences.length - 1)),
  );
  const rate = clampRate(opts.rate ?? 1);
  const lang = opts.lang ?? "en";
  let currentAudio: HTMLAudioElement | null = null;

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
      const sentence = sentences[i] ?? "";
      const chunks = googleTtsChunkText(sentence);

      // Prefetch next sentence's audio while this one plays (hides HTTP latency).
      if (!signal.stopped) {
        const nextChunks = googleTtsChunkText(sentences[i + 1] ?? "");
        for (const nc of nextChunks) {
          const ns = plainTextForSpeech(nc);
          if (ns) void fetchGoogleTtsUrl(ns, lang).catch(() => {});
        }
      }

      try {
        for (const chunk of chunks) {
          if (signal.stopped) break;
          while (paused && !signal.stopped) {
            await sleep(80);
          }
          if (signal.stopped) break;
          const spoken = plainTextForSpeech(chunk);
          if (!spoken) continue;
          const url = await fetchGoogleTtsUrl(spoken, lang);
          if (signal.stopped) break;
          await new Promise<void>((resolve, reject) => {
            const audio = new Audio(url);
            currentAudio = audio;
            audio.playbackRate = rate;
            const done = () => {
              if (currentAudio === audio) currentAudio = null;
              resolve();
            };
            audio.addEventListener("ended", done, { once: true });
            audio.addEventListener(
              "error",
              () => {
                if (currentAudio === audio) currentAudio = null;
                reject(new Error("google_tts_play"));
              },
              { once: true },
            );
            if (paused) {
              resolve();
              return;
            }
            void audio.play().catch(reject);
          });
        }
      } catch {
        opts.onState("idle");
        return;
      }

      if (signal.stopped) break;
      if (!paused) {
        await sleep(pauseAfterSentenceMs(rate));
        i += 1;
        resumeIndex = i;
      }
    }

    if (!signal.stopped) {
      opts.onSentenceIndex(-1);
      opts.onState("idle");
    }
  })();

  return { pause, resume, stop };
}

export function articleGoogleSpeechSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined";
}
