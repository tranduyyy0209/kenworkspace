import { plainTextForSpeech } from "@/lib/english-speech";

const audioUrlCache = new Map<string, string>();

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function clampRate(rate: number): number {
  return Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
}

function pauseAfterSentenceMs(rate: number): number {
  return Math.round(120 / Math.sqrt(clampRate(rate)));
}

async function fetchAzureTtsUrl(text: string, voice: string): Promise<string> {
  const key = `${voice}:${text}`;
  const hit = audioUrlCache.get(key);
  if (hit) return hit;

  const res = await fetch("/api/azure-tts", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voice }),
  });
  if (!res.ok) throw new Error("azure_tts_unavailable");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  audioUrlCache.set(key, url);
  return url;
}

export type ArticleAzureSpeechHandle = {
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

/** Article listen via Azure Neural TTS (high quality, free 500K chars/month on F0 tier). */
export function startArticleAzureSpeech(
  sentences: string[],
  opts: {
    startIndex?: number;
    rate?: number;
    voice?: string;
    onSentenceIndex: (index: number) => void;
    onState: (state: "playing" | "paused" | "idle") => void;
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
      const spoken = plainTextForSpeech(sentence);

      if (spoken) {
        try {
          const url = await fetchAzureTtsUrl(spoken, voice);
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
                reject(new Error("azure_tts_play"));
              },
              { once: true },
            );
            if (paused) {
              resolve();
              return;
            }
            void audio.play().catch(reject);
          });
        } catch {
          opts.onState("idle");
          return;
        }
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

export function articleAzureSpeechSupported(): boolean {
  return typeof window !== "undefined" && typeof Audio !== "undefined";
}
