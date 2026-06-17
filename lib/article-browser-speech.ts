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

  // Base pause tuned for "read aloud" UX.
  const base = 140;

  // Longer pause after harder stops.
  const hardStop = /[.!?…]$/.test(t) ? 220 : 0;
  // Medium pause after commas/semicolons/colons.
  const softStop = /[,;:]$/.test(t) ? 120 : 0;
  // Short pause after closing quotes/parens.
  const closer = /["')\]]$/.test(t) ? 60 : 0;

  // Scale slightly down at faster speeds.
  const r = clampRate(rate);
  const scaled = (base + hardStop + softStop + closer) / Math.sqrt(r);
  return Math.round(Math.min(900, Math.max(40, scaled)));
}

function pauseAfterPhraseMs(text: string, rate: number): number {
  const t = text.trim();
  if (!t) return 0;
  const r = clampRate(rate);
  // Phrases are smaller than sentences → lighter base pause.
  const base = 70;
  const hard = /[.!?…]$/.test(t) ? 220 : 0;
  const soft = /[,;:]$/.test(t) ? 140 : 0;
  const dash = /[—–-]$/.test(t) ? 95 : 0;
  const closer = /["')\]]$/.test(t) ? 45 : 0;
  const scaled = (base + hard + soft + dash + closer) / Math.sqrt(r);
  return Math.round(Math.min(700, Math.max(25, scaled)));
}

/**
 * Browser TTS is often "flat" if you feed it full sentences.
 * Split into smaller phrases around punctuation to force more natural prosody.
 */
function splitIntoPhrases(sentence: string): string[] {
  const s = sentence.replace(/\s+/g, " ").trim();
  if (!s) return [];

  // Keep punctuation at the end of each phrase.
  const parts = s.split(/(?<=[,;:.!?…])\s+|(?<=\))\s+|(?<=])\s+|(?<=\")\s+|(?<=\')\s+|(?<=—)\s+|(?<=–)\s+/g);
  const out: string[] = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    // Avoid ultra-long phrases that still sound rushed.
    if (t.length > 160) {
      // Secondary split on conjunction-ish boundaries, keeping original text.
      const subs = t.split(/\s+(?=(and|but|or|so|because|which|that|who|where|when)\b)/i);
      for (const sub of subs) {
        const u = sub.trim();
        if (u) out.push(u);
      }
    } else {
      out.push(t);
    }
  }
  return out.length ? out : [s];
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

    let i = startAt;
    while (i < sentences.length) {
      if (signal.stopped) break;
      while (paused && !signal.stopped) {
        await sleep(80);
      }
      if (signal.stopped) break;

      opts.onSentenceIndex(i);
      const sentence = sentences[i] ?? "";
      const phrases = splitIntoPhrases(sentence);
      for (let j = 0; j < phrases.length; j += 1) {
        if (signal.stopped) break;
        while (paused && !signal.stopped) {
          await sleep(80);
        }
        if (signal.stopped) break;
        await speakOne(phrases[j]!, voice, rate, signal);
        if (signal.stopped) break;
        if (!paused && j < phrases.length - 1) {
          await sleep(pauseAfterPhraseMs(phrases[j]!, rate));
        }
      }
      if (signal.stopped) break;
      if (!paused) {
        // Add natural "tempo" between sentences (browser TTS otherwise runs flat).
        await sleep(pauseAfterSentenceMs(sentence, rate));
      }
      if (!paused) i += 1;
    }

    if (!signal.stopped) {
      opts.onSentenceIndex(-1);
      opts.onState("idle");
    }
  })();

  return { pause, resume, stop };
}
