import { plainTextForSpeech } from "@/lib/english-speech";
import { googleTtsChunkText } from "@/lib/google-tts-chunk";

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
  getCurrentTime: () => number;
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

  const prefetchSentenceAhead = (fromIdx: number) => {
    for (let ahead = 1; ahead <= 3; ahead++) {
      const nextSentence = sentences[fromIdx + ahead] ?? "";
      if (!nextSentence) break;
      const nextChunks = googleTtsChunkText(nextSentence);
      for (const nc of nextChunks) {
        const ns = plainTextForSpeech(nc);
        if (!ns || preloadedAudios.has(ns)) continue;
        void fetchGoogleTtsUrl(ns, lang).then(url => {
          if (signal.stopped) return;
          const audio = new Audio(url);
          audio.preload = "auto";
          audio.playbackRate = rate;
          preloadedAudios.set(ns, audio);
        }).catch(() => {});
      }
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
      const chunks = googleTtsChunkText(sentence);

      // Prefetch + preload Audio for next 3 sentences while current plays
      if (!signal.stopped) prefetchSentenceAhead(i);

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

export function articleGoogleSpeechSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined";
}
