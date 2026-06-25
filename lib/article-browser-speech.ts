import { plainTextForSpeech, speechSynthesisSupported } from "@/lib/english-speech";
import {
  listBrowserEnglishVoices,
  resolveBrowserSpeechVoice,
} from "@/lib/tts-voice-preference";

export function articleBrowserSpeechSupported(): boolean {
  return speechSynthesisSupported();
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

function clampRate(rate: number): number {
  return Math.min(2, Math.max(0.5, Number.isFinite(rate) ? rate : 1));
}

function pauseAfterSentenceMs(text: string, rate: number): number {
  const t = text.trim();
  if (!t) return 0;

  // Browser TTS already inserts prosodic pauses at sentence boundaries, so
  // we only add a small bridging gap to avoid the next utterance firing
  // instantly on top of the engine's own trailing silence.
  const base = 40;

  // Tiny extra gap for hard stops — browser handles the bulk of it.
  const hardStop = /[.!?…]$/.test(t) ? 30 : 0;
  // Medium pause after commas/semicolons/colons.
  const softStop = /[,;:]$/.test(t) ? 30 : 0;
  // Short pause after closing quotes/parens.
  const closer = /["')\]]$/.test(t) ? 20 : 0;

  // Scale slightly down at faster speeds.
  const r = clampRate(rate);
  const scaled = (base + hardStop + softStop + closer) / Math.sqrt(r);
  return Math.round(Math.min(300, Math.max(20, scaled)));
}

function speakOne(
  text: string,
  voice: SpeechSynthesisVoice | null,
  rate: number,
  signal: { stopped: boolean },
): Promise<void> {
  return new Promise((resolve) => {
    if (!speechSynthesisSupported() || signal.stopped) {
      resolve();
      return;
    }
    const spoken = plainTextForSpeech(text);
    if (!spoken) {
      resolve();
      return;
    }
    const synth = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = "en-US";
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    const done = () => resolve();
    utterance.onend = done;
    utterance.onerror = done;
    synth.speak(utterance);
  });
}

export type ArticleBrowserSpeechHandle = {
  pause: () => void;
  resume: () => void;
  stop: () => void;
};

/** Read sentences aloud with the browser — supports start index (seek) and stop. */
export function startArticleBrowserSpeech(
  sentences: string[],
  opts: {
    startIndex?: number;
    rate?: number;
    onSentenceIndex: (index: number) => void;
    onState: (state: "playing" | "paused" | "idle") => void;
  },
): ArticleBrowserSpeechHandle {
  const signal = { stopped: false };
  let paused = false;
  const rate = clampRate(opts.rate ?? 1);
  const startAt = Math.max(
    0,
    Math.min(opts.startIndex ?? 0, Math.max(0, sentences.length - 1)),
  );

  const stop = () => {
    signal.stopped = true;
    paused = false;
    if (speechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
    opts.onState("idle");
  };

  const pause = () => {
    if (signal.stopped || paused) return;
    paused = true;
    if (speechSynthesisSupported()) {
      window.speechSynthesis.cancel();
    }
    opts.onState("paused");
  };

  const resume = () => {
    if (signal.stopped || !paused) return;
    paused = false;
    opts.onState("playing");
  };

  void (async () => {
    if (!speechSynthesisSupported() || !sentences.length) {
      opts.onState("idle");
      return;
    }

    window.speechSynthesis.cancel();
    const voices = await listBrowserEnglishVoices();
    const voice = resolveBrowserSpeechVoice(voices);
    if (signal.stopped) return;

    await new Promise<void>((r) => window.setTimeout(r, 0));
    if (signal.stopped) return;

    opts.onState("playing");

    // Chrome stops speechSynthesis after ~15s without interaction — periodic
    // pause+resume keeps it alive for long articles.
    const keepAlive = window.setInterval(() => {
      const synth = window.speechSynthesis;
      if (!signal.stopped && !paused && synth.speaking) {
        synth.pause();
        synth.resume();
      }
    }, 10_000);

    let i = startAt;
    while (i < sentences.length) {
      if (signal.stopped) break;
      while (paused && !signal.stopped) {
        await sleep(80);
      }
      if (signal.stopped) break;

      opts.onSentenceIndex(i);
      const sentence = sentences[i] ?? "";
      await speakOne(sentence, voice, rate, signal);
      if (signal.stopped) break;
      if (!paused) {
        // Add natural "tempo" between sentences (browser TTS otherwise runs flat).
        await sleep(pauseAfterSentenceMs(sentence, rate));
      }
      if (!paused) i += 1;
    }

    window.clearInterval(keepAlive);

    if (!signal.stopped) {
      opts.onSentenceIndex(-1);
      opts.onState("idle");
    }
  })();

  return { pause, resume, stop };
}
